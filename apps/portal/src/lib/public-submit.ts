import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { validateOrigin, isAppOrigin, getClientIP, hashIP } from "@/lib/validation";
import { isRateLimited } from "@/lib/rate-limit";
import { bodyWithin, closedBy, storeSubmission } from "@/lib/submit-stages";
import {
  answerOf,
  anywhereToday,
  dateOfBirth,
  numberAnswer,
  validateSubmission,
  websiteAddress,
} from "../../embed/src/validation";
import { storedPhone } from "../../embed/src/phone";

type RateLimitConfig = {
  max: number;
  windowMs: number;
};

type SubmitOptions = {
  request: NextRequest;
  formId: string;
  allowMethods: string;
  rateLimit: RateLimitConfig;
};

function jsonResponse(
  payload: Record<string, unknown>,
  status: number,
  origin: string | null,
  allowMethods: string
) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Access-Control-Allow-Origin": origin || "*",
      "Access-Control-Allow-Methods": allowMethods,
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

// Maximum payload size (64KB)
const MAX_PAYLOAD_SIZE = 64 * 1024;

export async function handlePublicSubmit({
  request,
  formId,
  allowMethods,
  rateLimit,
}: SubmitOptions) {
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");

  const form = await prisma.form.findUnique({
    where: { id: formId },
    include: {
      fields: {
        where: { retiredAt: null },
        orderBy: { order: "asc" },
      },
    },
  });

  // A form with no type is only a site's, and answers at its own address
  // (src/lib/site-forms/submit.ts).
  if (!form?.type) {
    return jsonResponse({ error: "Form not found" }, 404, origin, allowMethods);
  }

  // A hosted form takes submissions only from its own page, on the portal's
  // origin; an embed or HTML form on another site is refused.
  if (form.type === "HOSTED" && !isAppOrigin(origin, referer)) {
    return jsonResponse(
      {
        error: "This form is only available at its hosted URL.",
        code: "FORM_HOSTED_ONLY",
      },
      403,
      origin,
      allowMethods
    );
  }

  if (!form.published) {
    return jsonResponse(
      {
        error: "This form is not currently accepting responses",
        code: "FORM_INACTIVE",
      },
      403,
      origin,
      allowMethods
    );
  }

  if (!validateOrigin(origin, form.allowedOrigins, referer)) {
    return jsonResponse(
      { error: "Origin not allowed" },
      403,
      origin,
      allowMethods
    );
  }

  const clientIP = getClientIP(request);
  const ipHash = hashIP(clientIP);
  if (isRateLimited(ipHash, rateLimit.max, rateLimit.windowMs)) {
    return jsonResponse(
      { error: "Rate limit exceeded" },
      429,
      origin,
      allowMethods
    );
  }

  const closed = await closedBy(form);
  if (closed) {
    const error =
      closed === "deadline"
        ? "This form is no longer accepting submissions"
        : "This form has reached its maximum number of submissions";
    return jsonResponse({ error }, 403, origin, allowMethods);
  }

  const text = await bodyWithin(request, MAX_PAYLOAD_SIZE);
  if (text === null) {
    return jsonResponse({ error: "Payload too large" }, 413, origin, allowMethods);
  }

  let formData: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("Not an object");
    }
    formData = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400, origin, allowMethods);
  }

  // A key is a field's answer or the honeypot; anything else is refused.
  // The form's own checks follow. The server can't know the visitor's date,
  // so a bound of "today" takes any date it is somewhere.
  const fieldNames = new Set(form.fields.map((field) => field.name));
  const errors: Record<string, string> = {};
  for (const key of Object.keys(formData)) {
    if (!fieldNames.has(key) && key !== form.honeypotField) {
      errors[key] = "This form has no field by that name.";
    }
  }
  Object.assign(errors, validateSubmission(form.fields, formData, anywhereToday()));

  if (Object.keys(errors).length > 0) {
    return jsonResponse(
      { error: "Validation failed", fields: errors },
      400,
      origin,
      allowMethods
    );
  }

  // Only the fields are stored, as checked: an email trimmed; a phone's number
  // as E.164 (+12015550123), however it was written; a date of birth as
  // YYYY-MM-DD, like a Date's answer; a number without the commas or spaces
  // it was written with; a website with https:// when typed without one.
  const data: Record<string, unknown> = {};
  for (const field of form.fields) {
    const value = answerOf(formData, field.name);
    if (value === undefined) continue;
    data[field.name] = value;
    if (field.type === "PHONE" && value) {
      data[field.name] = storedPhone(value as Record<string, string>);
      continue;
    }
    if (typeof value !== "string" || value.trim() === "") continue;

    if (field.type === "EMAIL") {
      data[field.name] = value.trim();
    } else if (field.type === "DATE_OF_BIRTH") {
      data[field.name] = dateOfBirth(value) ?? value;
    } else if (field.type === "NUMBER") {
      data[field.name] = numberAnswer(value) ?? value;
    } else if (field.type === "WEBSITE") {
      data[field.name] = websiteAddress(value) ?? value;
    }
  }

  const submission = await storeSubmission({
    form,
    fields: form.fields,
    data,
    request,
    ipHash,
    spam: form.honeypotField && formData[form.honeypotField] ? "decoy" : null,
  });

  // The bell needs no write: it counts unread submissions themselves
  // (`UNREAD_SUBMISSION` in data-access/notifications.ts).

  return jsonResponse(
    { success: true, id: submission.id },
    200,
    origin,
    allowMethods
  );
}
