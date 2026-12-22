import { z } from "zod";

// ---------------------------------------------------------------------------
// Field metadata (PRD D36). Every value an owner can see carries a kind (which
// picks the visual editor's input), a label (what the editor and change
// summaries call it), and optionally a description (what the model reads in
// the JSON Schema; these descriptions are where that wording lives).

export const FIELD_KINDS = [
  "text",
  "paragraph",
  "price",
  "date",
  "time",
  "hours",
  "link",
  "url",
  "email",
  "phone",
  "image",
  "reference",
  "choice",
  "id",
  "session",
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

export interface FieldMeta {
  kind: FieldKind;
  label: string;
  description?: string;
  /**
   * Canopy's on every site (PRD D50): an owner edit may not change it. Ids,
   * page paths, navigation labels, SEO fields, eyebrows, and buttons.
   */
  canopy?: true;
}

const field = <T extends z.ZodType>(schema: T, meta: FieldMeta): T => schema.meta({ ...meta });

const CANOPY_NOTE = "Canopy's to change: an owner edit can't.";

/** Marks a field as Canopy's (PRD D50), keeping its kind and label. */
const canopy = <T extends z.ZodType>(schema: T): T => {
  const meta = schema.meta() as unknown as FieldMeta;
  const description = meta.description ? `${meta.description} ${CANOPY_NOTE}` : CANOPY_NOTE;
  return schema.meta({ ...meta, description, canopy: true }) as T;
};

// Every editable string is plain text: no markup, so no validator can be
// defeated by a span inside a field, and nothing a client or a model writes
// can become HTML on the page.
const plain = (max: number) =>
  z
    .string()
    .trim()
    .min(1, "Can't be empty")
    .max(max, `Must be ${max} characters or fewer`)
    .refine((v) => !/[<>]/.test(v), "Plain text only: no < or >")
    // A page renders neither: a line break collapses into a space, and
    // markdown shows as stray characters (PRD D50).
    .refine((v) => !/[\r\n\u2028\u2029]/.test(v), "One line only: no line breaks")
    .refine((v) => !/\*\*|__|^#{1,6}\s|^[-*+]\s/.test(v), "Plain text only: no markdown (**, __, #, or a list marker)");

const text = (max: number, label: string, description?: string) => field(plain(max), { kind: "text", label, description });
const paragraph = (max: number, label: string, description?: string) => field(plain(max), { kind: "paragraph", label, description });

const idFormat = () =>
  z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, digits, and hyphens only")
    .max(60);

/** Stable identifier for an entry: lowercase letters, digits, inner hyphens. */
export const Id = field(idFormat(), {
  kind: "id",
  label: "ID",
  description: "Stable once set; never renamed to match a new name. A new entry gets one.",
  canopy: true,
});

/**
 * Another entry named by its id, such as a featured service. The format is an
 * id's, but which entries it names is the owner's to choose, so it is not
 * Canopy's the way an entry's own id is (PRD D50).
 */
const reference = (label: string, description?: string) => field(idFormat(), { kind: "reference", label, description });

// A link is written into attributes and structured data, so it may not carry
// the characters that end one (markup, quotes, whitespace), even though a
// browser would accept some of them.
const HttpsUrl = z
  .string()
  .max(500)
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "Must be a full https:// link")
  .refine((v) => !/[\s<>"'`\\]/.test(v), "Links can't contain spaces, quotes, or < >");

/** A link target: a path on this site, an in-page anchor, or an https URL. */
export const Href = z
  .string()
  .max(500)
  .refine(
    (v) => /^\/[A-Za-z0-9\-._~/#?=&%]*$/.test(v) || /^#[A-Za-z0-9\-_]+$/.test(v) || HttpsUrl.safeParse(v).success,
    "Must be a path on this site (/services), an anchor (#contact), or an https:// link",
  );

const time = (label: string) => field(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM"), { kind: "time", label });
const Time = time("Time");
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export const SOCIAL_NETWORKS = ["instagram", "facebook", "tiktok", "google", "yelp", "x", "youtube", "pinterest", "other"] as const;

const CtaFields = z
  .object({ label: text(40, "Button label"), href: field(Href, { kind: "link", label: "Button link" }) })
  .strict();

/** A page's button: Canopy's (D50). An announcement's link is the owner's, so it uses the fields without the flag. */
const Cta = canopy(field(CtaFields, { kind: "link", label: "Button" }));

/**
 * A list whose entries carry ids, each unique within the list. Entries are
 * addressed by id (PRD D36), so an id never repeats in its list.
 */
const uniqueIds = <T extends z.ZodType<{ id: string }>>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .superRefine((items, ctx) => {
      const seen = new Set<string>();
      items.forEach((it, i) => {
        if (seen.has(it.id)) ctx.addIssue({ code: "custom", message: `Duplicate id "${it.id}"`, path: [i, "id"] });
        seen.add(it.id);
      });
    });

// ---------------------------------------------------------------------------
// site: the business itself (singleton)

export const WeeklyHours = z
  .object({
    kind: z.literal("weekly"),
    days: z
      .array(
        z
          .object({ day: z.enum(DAYS), opens: Time, closes: Time })
          .strict()
          .refine((d) => d.opens < d.closes, { message: "Closing time must be after opening time", path: ["closes"] }),
      )
      .max(14),
    note: text(200, "Hours note").optional(),
  })
  .strict();

export const FreeformHours = z.object({ kind: z.literal("freeform"), text: paragraph(300, "Hours") }).strict();

export const SocialSchema = z
  .object({
    id: Id,
    network: field(z.enum(SOCIAL_NETWORKS), { kind: "choice", label: "Network" }),
    url: field(HttpsUrl, { kind: "url", label: "Link" }),
    handle: text(60, "Handle").optional(),
  })
  .strict();

/** A certification the business holds, as its certifying body records it. */
export const CertificationSchema = z
  .object({
    id: Id,
    name: text(120, "Certification", "The full name, as structured data and anyone spelling it out use it."),
    shortName: text(40, "Short name", "Where space is tight, such as a line of designations.").optional(),
    number: field(
      plain(40).regex(/^[A-Za-z0-9-]+$/, "Letters, digits, and hyphens only, without a leading #"),
      { kind: "text", label: "Certification number" },
    ).optional(),
    verifyOn: text(80, "Where to verify", "Where a buyer can look the certification up, such as Cal eProcure.").optional(),
  })
  .strict();

const NaicsCode = field(z.string().regex(/^\d{6}$/, "Six digits, like 541511"), { kind: "text", label: "NAICS code" });

export const CredentialsSchema = z
  .object({
    certifications: uniqueIds(CertificationSchema, 12).optional(),
    naics: field(
      z
        .array(NaicsCode)
        .max(20)
        .superRefine((codes, ctx) => {
          codes.forEach((c, i) => {
            if (codes.indexOf(c) !== i) ctx.addIssue({ code: "custom", message: `${c} is listed twice`, path: [i] });
          });
        }),
      { kind: "text", label: "NAICS codes", description: "Six digits each, in the order shown." },
    ).optional(),
  })
  .strict();

export const SiteSchema = z
  .object({
    name: text(80, "Business name"),
    tagline: text(200, "Tagline").optional(),
    description: paragraph(300, "Description"),
    contact: z
      .object({
        phone: field(plain(30), { kind: "phone", label: "Phone" }).optional(),
        email: field(z.email().max(254), { kind: "email", label: "Email" }).optional(),
        address: z
          .object({
            street: text(120, "Street").optional(),
            locality: text(80, "City"),
            region: text(40, "State"),
            postalCode: text(20, "ZIP code").optional(),
            country: field(z.string().regex(/^[A-Z]{2}$/, "Two-letter country code, e.g. US"), { kind: "text", label: "Country" }),
          })
          .strict()
          .optional(),
        bookingUrl: field(HttpsUrl, { kind: "url", label: "Booking link" }).optional(),
      })
      .strict(),
    // Optional: an organization that keeps no hours (it meets at events, or works
    // by its own calendar) has none to state, and shouldn't have to invent a line.
    hours: field(z.discriminatedUnion("kind", [WeeklyHours, FreeformHours]), {
      kind: "hours",
      label: "Hours",
      description: "The regular week, 24-hour times. One-off closures and holiday hours are announcements.",
    }).optional(),
    socials: uniqueIds(SocialSchema, 10),
    credentials: CredentialsSchema.optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// pages: one entry per page; each section renders once, in one place

/** One of a section's cards: a step, a reason, a value; a grouping that means nothing outside its section (PRD D48). */
/** Path under the site's src/assets, e.g. images/gallery/gallery-1.jpg. */
export const AssetPath = z
  .string()
  .max(200)
  .regex(/^[a-z0-9][a-z0-9_\-/]*\.(?:jpe?g|png|webp|avif)$/i, "An image path under src/assets, like images/gallery/photo.jpg")
  .refine((v) => !v.split("/").includes(".."), "Must stay under src/assets");

/**
 * An image in a place on a page: a hero's, a section's, a card's. The place
 * decides its size and shape; the content names the file and says what it shows.
 * Only a picture in a frame belongs here (PRD D41): an image with text over
 * it, or one the design is otherwise built on, stays in the site's template.
 */
export const ImageSchema = z
  .object({
    src: field(AssetPath, { kind: "image", label: "Image" }),
    alt: text(200, "Alt text", "Describes what is in the image for someone who can't see it; it does not sell."),
    caption: text(200, "Caption").optional(),
  })
  .strict();

export const CardSchema = z
  .object({
    id: Id,
    eyebrow: canopy(text(60, "Card eyebrow")).optional(),
    title: text(120, "Card title").optional(),
    body: paragraph(800, "Card text").optional(),
    image: ImageSchema.optional(),
    cta: Cta.optional(),
  })
  .strict();

export const SectionSchema = z
  .object({
    id: Id,
    eyebrow: canopy(text(60, "Eyebrow")).optional(),
    heading: text(120, "Heading").optional(),
    body: field(z.array(paragraph(1200, "Paragraph")).max(12), { kind: "paragraph", label: "Paragraphs" }).optional(),
    quote: paragraph(400, "Quote").optional(),
    image: ImageSchema.optional(),
    cta: Cta.optional(),
    /** The section's cards, in page order. */
    cards: uniqueIds(CardSchema, 24).optional(),
    /** Featured services, by service id; name and price come from the menu. */
    serviceIds: field(z.array(reference("Featured service", "The id of a service on the menu.")).max(24), {
      kind: "reference",
      label: "Featured services",
      description: "A featured service shows the menu's name and price. To change either, edit the menu.",
    }).optional(),
  })
  .strict();

export const PageSchema = z
  .object({
    id: Id,
    path: canopy(field(z.string().regex(/^\/(?:[a-z0-9-]+\/?)*$/, "A path like / or /services"), { kind: "link", label: "Page path" })),
    navLabel: canopy(text(30, "Menu label")).optional(),
    title: canopy(text(70, "Page title")),
    description: canopy(paragraph(200, "Search description")),
    hero: z
      .object({ headline: text(120, "Headline").optional(), subheadline: text(300, "Subheadline").optional(), image: ImageSchema.optional(), cta: Cta.optional() })
      .strict()
      .optional(),
    sections: z.array(SectionSchema).max(20),
  })
  .strict()
  .superRefine((page, ctx) => {
    const seen = new Set<string>();
    page.sections.forEach((s, i) => {
      if (seen.has(s.id)) ctx.addIssue({ code: "custom", message: `Duplicate section id "${s.id}"`, path: ["sections", i, "id"] });
      seen.add(s.id);
    });
  });

// ---------------------------------------------------------------------------
// services: the menu, grouped by category

const PriceLabel = field(plain(40), {
  kind: "price",
  label: "Price",
  description: 'Display text, written the way the menu writes it ("$90", "From $150").',
});

/** A service. Its id is unique across the whole menu, since pages feature services by id. */
export const ServiceSchema = z
  .object({
    id: Id,
    name: text(80, "Service name"),
    priceLabel: PriceLabel,
    duration: text(30, "Duration").nullable().optional(),
    description: paragraph(200, "Description").optional(),
  })
  .strict();

export const ServiceGroupSchema = z.object({ id: Id, name: text(80, "Group name"), services: z.array(ServiceSchema).min(1) }).strict();

const hasItems = (v: { services?: unknown[]; groups?: unknown[]; sections?: unknown[] }) =>
  Boolean(v.services?.length || v.groups?.length || v.sections?.length);

export const CategorySectionSchema = z
  .object({
    id: Id,
    name: text(80, "Section name"),
    services: z.array(ServiceSchema).optional(),
    groups: uniqueIds(ServiceGroupSchema, 50).optional(),
  })
  .strict()
  .refine(hasItems, "A section needs services or groups");

export const CategorySchema = z
  .object({
    id: Id,
    name: text(60, "Category name"),
    fromPriceLabel: field(plain(40), { kind: "price", label: "Starting price" }).optional(),
    description: paragraph(400, "Description").nullable().optional(),
    services: z.array(ServiceSchema).optional(),
    groups: uniqueIds(ServiceGroupSchema, 50).optional(),
    sections: uniqueIds(CategorySectionSchema, 50).optional(),
  })
  .strict()
  .refine(hasItems, "A category needs services, groups, or sections");

// ---------------------------------------------------------------------------
// reviews, gallery, announcements

export const ReviewSchema = z
  .object({
    id: Id,
    quote: paragraph(500, "Review", "A real customer's exact words, as the owner gives them."),
    author: text(60, "Name"),
    source: text(60, "Source").optional(),
  })
  .strict();

export const GalleryItemSchema = z
  .object({
    id: Id,
    src: field(AssetPath, { kind: "image", label: "Photo" }),
    alt: text(200, "Alt text", "Describes what is in the photo for someone who can't see it; it does not sell."),
  })
  .strict();

export const AnnouncementSchema = z
  .object({
    id: Id,
    message: text(160, "Message", "160 characters or fewer."),
    startsOn: field(IsoDate, { kind: "date", label: "Starts", description: "YYYY-MM-DD; set whenever the message is about a date." }).optional(),
    endsOn: field(IsoDate, { kind: "date", label: "Ends", description: "YYYY-MM-DD; the banner hides itself after this day." }).optional(),
    link: CtaFields.optional(),
  })
  .strict()
  .refine((a) => !a.startsOn || !a.endsOn || a.startsOn <= a.endsOn, {
    message: "The end date must be on or after the start date",
    path: ["endsOn"],
  });

// ---------------------------------------------------------------------------
// faqs: questions and answers, in the order a page shows them

export const FaqSchema = z
  .object({
    id: Id,
    question: text(200, "Question", "As a customer would ask it."),
    answer: paragraph(1200, "Answer"),
    /** Where the answer sends the reader next, shown after it. Canopy's, like a page's buttons (D50). */
    link: canopy(field(CtaFields, { kind: "link", label: "Link", description: "Where the answer sends the reader next, shown after it." })).optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// classes: what a gym, studio, or school teaches, each with its weekly sessions

/** Each day once, in any order. */
const Days = field(
  z
    .array(z.enum(DAYS))
    .min(1, "Pick at least one day")
    .max(7)
    .superRefine((days, ctx) => {
      days.forEach((d, i) => {
        if (days.indexOf(d) !== i) ctx.addIssue({ code: "custom", message: `${d} is listed twice`, path: [i] });
      });
    }),
  { kind: "choice", label: "Days" },
);

/** One weekly time slot. A template marks it whole; the canvas opens it in the Quick Edit popover. */
export const SessionSchema = field(
  z
    .object({
      id: Id,
      days: Days,
      starts: time("Starts"),
      ends: time("Ends"),
      note: text(40, "Note", "A word or two the timetable shows, such as Free or By appointment.").optional(),
    })
    .strict()
    .refine((s) => s.starts < s.ends, { message: "The end time must be after the start time", path: ["ends"] }),
  { kind: "session", label: "Session", description: "One weekly time slot: its days and its 24-hour start and end times." },
);

export const ClassSchema = z
  .object({
    id: Id,
    name: text(80, "Class name"),
    shortName: text(40, "Short name", "Where space is tight, such as the timetable.").optional(),
    level: text(40, "Level", 'Who the class is for, as the business says it ("All levels", "Youth").').optional(),
    description: paragraph(400, "Description"),
    lengths: field(z.array(plain(20)).min(1).max(6), {
      kind: "text",
      label: "Session lengths",
      description: 'The lengths an appointment can be booked for, written the way the business writes them ("30 min").',
    }).optional(),
    sessions: uniqueIds(SessionSchema, 30).optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// team: the people the business names

export const TeamMemberSchema = z
  .object({
    id: Id,
    name: text(80, "Name"),
    role: text(60, "Role", "Their title or what they do, as the business says it."),
    note: text(60, "Note", "A short line shown with the role: a credential, a branch of service, years in the trade.").optional(),
    /** Which part of the team they are shown in, when a site shows more than one (Board, Staff). The templates place people by it, so it is Canopy's. */
    group: canopy(text(40, "Group", "Which part of the team they are shown in, when the site shows more than one.")).optional(),
    bio: paragraph(800, "Bio").optional(),
    photo: field(AssetPath, { kind: "image", label: "Photo", description: "A headshot. Its alt text is the person's name." }).optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// forms: the forms on the site's pages, and what each asks. The portal keeps
// a copy of each entry beside its responses (portal, site-forms/copy.ts).

export const QUESTION_TYPES = [
  "name",
  "email",
  "phone",
  "short-text",
  "long-text",
  "choose-one",
  "choose-several",
  "date",
  "number",
  "approval",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/**
 * A question's id, which its answers are stored under. An underscore is
 * allowed for a form that came from Canopy Forms, whose answers are already
 * stored under names that have them.
 */
const QuestionId = field(z.string().regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, "Lowercase letters, digits, hyphens, and underscores only").max(60), {
  kind: "id",
  label: "ID",
  description: "Answers are stored under it, so it never changes, however the question is reworded. A new question gets one.",
  canopy: true,
});

export const QuestionSchema = z
  .object({
    id: QuestionId,
    type: field(z.enum(QUESTION_TYPES), {
      kind: "choice",
      label: "Kind of question",
      description: "Stays as it is once the question is live: a different kind is a new question.",
    }),
    label: text(300, "Question", "What the visitor is asked. For approval, the statement they agree to, which is stored with each answer."),
    help: text(200, "Help text", "A short line under the question.").optional(),
    required: field(z.boolean(), { kind: "choice", label: "Required" }).optional(),
    choices: field(z.array(text(120, "Choice")).min(1).max(30), { kind: "text", label: "Choices" }).optional(),
    choicesFrom: field(z.literal("services"), {
      kind: "choice",
      label: "Choices from the site",
      description: "Offers the services on the menu, by name, in place of choices of its own.",
    }).optional(),
  })
  .strict()
  .superRefine((q, ctx) => {
    if (q.type === "choose-one" || q.type === "choose-several") {
      if (Boolean(q.choices) === Boolean(q.choicesFrom)) {
        ctx.addIssue({ code: "custom", message: "A choice question needs its choices, or choicesFrom, and not both", path: ["choices"] });
      }
      q.choices?.forEach((c, i) => {
        if (q.choices!.findIndex((o) => o.toLowerCase() === c.toLowerCase()) !== i) {
          ctx.addIssue({ code: "custom", message: `"${c}" is listed twice`, path: ["choices", i] });
        }
      });
    } else if (q.choices || q.choicesFrom) {
      ctx.addIssue({ code: "custom", message: "Only choose-one and choose-several have choices", path: [q.choices ? "choices" : "choicesFrom"] });
    }
  });

export const FormSchema = z
  .object({
    id: Id,
    /** Set on a form Canopy built, whose questions an owner rewords and never adds or removes (lane.ts). */
    madeByCanopy: canopy(field(z.literal(true), { kind: "choice", label: "Made by Canopy" })).optional(),
    title: text(120, "Form title"),
    description: paragraph(600, "Form description").optional(),
    questions: uniqueIds(QuestionSchema, 30).min(1, "A form needs a question"),
    thanks: paragraph(400, "Thank-you message", "Shown once the form is sent.").optional(),
    closesOn: field(IsoDate, { kind: "date", label: "Closes", description: "YYYY-MM-DD; the last day the form can be sent." }).optional(),
    places: field(z.number().int().min(1).max(10_000), {
      kind: "text",
      label: "Places",
      description: "The most responses the form takes before it closes.",
    }).optional(),
    /** Cloudflare Turnstile's site key, for a form that spam gets through to. The page shows its check and the portal expects its token. */
    turnstile: canopy(field(z.string().regex(/^[A-Za-z0-9_-]{10,60}$/, "A Turnstile site key"), { kind: "text", label: "Turnstile key" })).optional(),
  })
  .strict();

export const PagesSchema = uniqueIds(PageSchema, 30);
export const FaqsSchema = uniqueIds(FaqSchema, 40);
export const ServicesSchema = uniqueIds(CategorySchema, 30);
export const ReviewsSchema = uniqueIds(ReviewSchema, 30);
export const GallerySchema = field(uniqueIds(GalleryItemSchema, 60), { kind: "image", label: "Gallery", description: "Page order is list order." });
export const AnnouncementsSchema = uniqueIds(AnnouncementSchema, 5);
export const ClassesSchema = uniqueIds(ClassSchema, 40);
export const TeamSchema = uniqueIds(TeamMemberSchema, 40);
export const FormsSchema = uniqueIds(FormSchema, 40);

export type Site = z.infer<typeof SiteSchema>;
export type Social = z.infer<typeof SocialSchema>;
export type Credentials = z.infer<typeof CredentialsSchema>;
export type Certification = z.infer<typeof CertificationSchema>;
export type Faq = z.infer<typeof FaqSchema>;
export type Page = z.infer<typeof PageSchema>;
export type Section = z.infer<typeof SectionSchema>;
export type Card = z.infer<typeof CardSchema>;
export type Category = z.infer<typeof CategorySchema>;
export type Service = z.infer<typeof ServiceSchema>;
export type Review = z.infer<typeof ReviewSchema>;
export type GalleryItem = z.infer<typeof GalleryItemSchema>;
export type Announcement = z.infer<typeof AnnouncementSchema>;
export type ClassInfo = z.infer<typeof ClassSchema>;
export type Session = z.infer<typeof SessionSchema>;
export type TeamMember = z.infer<typeof TeamMemberSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type SiteForm = z.infer<typeof FormSchema>;
