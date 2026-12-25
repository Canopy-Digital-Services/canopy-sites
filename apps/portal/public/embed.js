"use strict";(()=>{var v={fontSize:16,text:"#18181b",background:"#ffffff",fieldBackground:"#ffffff",primary:"#005F6A",border:"#e4e4e7",radius:4,density:"normal",buttonWidth:"full",buttonAlign:"left",titleSize:28,titleWeight:"normal",titleAlign:"left",labelSize:18,labelWeight:"normal"},H=new Set;function T(n,e){if(!n)return e;let r=n.trim();return r?/^var\(/i.test(r)||/^rgb/i.test(r)||/^hsl/i.test(r)||/^color\(/i.test(r)||/^(transparent|currentcolor|inherit)$/i.test(r)||/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(r)?r:/^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(r)?`#${r}`:e:e}function ee(n){if(!n)return{};let{headingFont:e,...r}=n;return e?{titleFont:e,labelFont:e,...r}:r}function re(n,e){return{...v,...ee(n),...ee(e)}}function Te(n){let e=/^#?([0-9a-f]{6})$/i.exec(n.trim());if(!e)return null;let r=parseInt(e[1],16);return[r>>16&255,r>>8&255,r&255]}function Ce(n,e,r){let[t,o,a]=[n,e,r].map(l=>{let i=l/255;return i<=.03928?i/12.92:Math.pow((i+.055)/1.055,2.4)});return .2126*t+.7152*o+.0722*a}function te(n){let e=Te(n);return e?Ce(...e):null}function we(n,e){let r=te(n);if(r===null||r<=.179)return"#ffffff";let t=te(e);return t!==null&&(r+.05)/(t+.05)>=4.5?e:v.text}function ae(n,e){var u,c,h,d,m,s;let r=ne(e.bodyFont,e.fontFamily);n.style.setProperty("--canopy-font",r);for(let[p,y]of[["--canopy-title-font",e.titleFont],["--canopy-label-font",e.labelFont]]){let b=ne(y);n.style.setProperty(p,b==="inherit"?"var(--canopy-font)":b)}n.style.setProperty("--canopy-font-size",`${(u=e.fontSize)!=null?u:v.fontSize}px`);let t=T(e.text,v.text);n.style.setProperty("--canopy-text",t),n.style.setProperty("--canopy-bg",T(e.background,v.background)),n.style.setProperty("--canopy-field-bg",T(e.fieldBackground,v.fieldBackground));let o=T(e.primary,v.primary);n.style.setProperty("--canopy-primary",o),n.style.setProperty("--canopy-button-text",T(e.buttonTextColor,"")||we(o,t)),n.style.setProperty("--canopy-border",T(e.border,v.border)),n.style.setProperty("--canopy-radius",`${(c=e.radius)!=null?c:v.radius}px`),n.style.setProperty("--canopy-button-width",e.buttonWidth==="auto"?"auto":"100%"),n.style.setProperty("--canopy-button-align",e.buttonAlign||v.buttonAlign);let a={sm:"1.25em",md:"1.5em",lg:"1.875em",xl:"2.25em"},l=(p,y)=>{var f;let b=Number(p);return b>0?`${b}px`:(f=a[String(p)])!=null?f:`${Number(y)}px`};n.style.setProperty("--canopy-title-size",l(e.titleSize,v.titleSize)),n.style.setProperty("--canopy-label-size",l(e.labelSize,v.labelSize));let i={light:"300",normal:"400",medium:"500",bold:"700",semibold:"700"};n.style.setProperty("--canopy-title-weight",(d=i[(h=e.titleWeight)!=null?h:"normal"])!=null?d:"400"),n.style.setProperty("--canopy-label-weight",(s=i[(m=e.labelWeight)!=null?m:"normal"])!=null?s:"400");for(let[p,y]of[["--canopy-title-color",e.titleColor],["--canopy-label-color",e.labelColor]]){let b=y?T(y,""):"";b?n.style.setProperty(p,b):n.style.removeProperty(p)}n.style.setProperty("--canopy-title-align",e.titleAlign==="center"?"center":"left")}function oe(n){switch(n.density){case"compact":return"canopy-density-compact";case"comfortable":return"canopy-density-comfortable";default:return"canopy-density-normal"}}function ne(n,e){return n&&n!=="inherit"?`'${n}', sans-serif`:e&&e!=="inherit"?e:"inherit"}function ie(n,e){let r=n.filter(l=>!!l&&l!=="inherit"&&!H.has(l));if(r.length===0)return;let t=r.map(l=>`family=${encodeURIComponent(l)}`).join("&"),o=`${e}/api/fonts?${t}`,a=document.createElement("link");a.rel="stylesheet",a.href=o,a.dataset.canopyFont="true",document.head.appendChild(a),r.forEach(l=>H.add(l))}function se(n){if(!n||H.has(n))return;let e=document.createElement("link");e.rel="stylesheet",e.href=n,e.dataset.canopyFont="true",document.head.appendChild(e),H.add(n)}var G="Name",Le={first:"First",middle:"Middle",middleInitial:"M.I.",last:"Last",single:G},S=["first","last"],le=["first","middle","middleInitial","last","single"];function ce(n){return[...n].sort((e,r)=>le.indexOf(e)-le.indexOf(r))}function F(n,e){var t;if(n!=null&&n.requiredParts)return n.requiredParts;let r=(t=n==null?void 0:n.parts)!=null?t:S;return e?r.filter(o=>o!=="middle"&&o!=="middleInitial"):[]}function D(n){return n==="middleInitial"?2:100}function R(n,e){return(e==null?void 0:e[n])||Le[n]||n}var Ne={line1:"Street",line2:"Apt, suite",city:"City",region:"State",postalCode:"ZIP"},pe=["line1","line2","city","region","postalCode"];function w(n){var r;let e=(r=n==null?void 0:n.parts)!=null?r:pe;return pe.filter(t=>e.includes(t))}function C(n,e){return(e==null?void 0:e[n])||Ne[n]||n}function X(n,e){return n!=null&&n.requiredParts?n.requiredParts:e?w(n).filter(r=>r!=="line2"):[]}var _=200,Se=/^\d{5}(-\d{4})?$/;function de(n,e,r){let t=w(e),o=X(e,r),a=i=>{var u;return String((u=n==null?void 0:n[i])!=null?u:"")},l=i=>a(i).trim();for(let i of t){if(o.includes(i)&&!l(i))return`${C(i,e==null?void 0:e.partLabels)} is required.`;if(a(i).length>_)return`${C(i,e==null?void 0:e.partLabels)} must be ${_} characters or fewer.`}return t.includes("postalCode")&&l("postalCode")&&!Se.test(l("postalCode"))?`${C("postalCode",e==null?void 0:e.partLabels)} must be a US ZIP code, like 12345 or 12345-6789.`:null}var j="Choose one...",q="Other",L="__other__";function $(n){let e=Array.isArray(n)?n:n==null?void 0:n.options;return Array.isArray(e)?e.filter(r=>typeof r=="object"&&r!==null&&typeof r.value=="string"):[]}function N(n){return!Array.isArray(n)&&(n==null?void 0:n.allowOther)===!0}var $e=6,ue=n=>(n==null?void 0:n.asButtons)===!0||$(n).length+(N(n)?1:0)<=$e;function Z(n,e,r,t){let o=n==="CHOOSE_SEVERAL"?e:typeof e=="string"?[e]:null;if(!Array.isArray(o)||o.some(i=>typeof i!="string"))return`${t} must be one of its options.`;if(new Set(o).size<o.length)return`${t} picks an option more than once.`;let a=$(r).map(i=>i.value),l=o.filter(i=>!a.includes(i));return l.length===0?null:!N(r)||l.length>1?`${t} must be one of its options.`:l[0].length>200?`${t} must be 200 characters or fewer.`:null}var Oe="Ext.";function z(n){let e=n==null?void 0:n.parts;return Array.isArray(e)&&e.includes("extension")?["number","extension"]:["number"]}function O(n){var e;return((e=n==null?void 0:n.partLabels)==null?void 0:e.extension)||Oe}function Y(n){let e=n.trim().replace(/[\s().-]/g,"");if(!/^\+?\d+$/.test(e))return null;let r=e.replace("+","");if(e.startsWith("+")&&!r.startsWith("1"))return r.length>=7&&r.length<=15?`+${r}`:null;let t=r.length===11&&r.startsWith("1")?r.slice(1):r;return t.length===10?`+1${t}`:null}var K=30,Pe=/^\d{1,10}$/,me=10;function he(n,e,r,t){var l,i,u,c;let o=(i=(l=n==null?void 0:n.number)==null?void 0:l.trim())!=null?i:"",a=(c=(u=n==null?void 0:n.extension)==null?void 0:u.trim())!=null?c:"";return o?o.length>K||!Y(o)?`${t} must be a phone number, like (201) 555-0123 or +44 20 7946 0958.`:a&&!Pe.test(a)?`${O(e)} must be a number, like 45.`:null:a?`${t} must include a phone number.`:r?`${t} is required.`:null}var B={TEXT:200,EMAIL:254,TEXTAREA:1e4,NUMBER:50,DATE:30,DATE_OF_BIRTH:10,WEBSITE:2e3};function fe(n){return typeof n.validation=="object"&&n.validation!==null?n.validation:{}}function V(n){if(n.type!=="TEXTAREA")return;let e=fe(n).maxLength;return Number.isInteger(e)&&e>=1&&e<=B.TEXTAREA?e:void 0}var U=n=>`${n.toLocaleString("en-US")} character${n===1?"":"s"}`,Me=/^[a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;function Ie(n){return n.length>320||/[\r\n]/.test(n)?!1:Me.test(n)}function P(n=new Date){let e=(r,t=2)=>String(r).padStart(t,"0");return`${e(n.getFullYear(),4)}-${e(n.getMonth()+1)}-${e(n.getDate())}`}function be(){let n=P();return{earliest:n,latest:n}}function ge(n){if(/^\d{4}-\d{2}-\d{2}$/.test(n)){let r=new Date(`${n}T00:00:00Z`);return!isNaN(r.getTime())&&r.toISOString().slice(0,10)===n?n:null}let e=new Date(n);return isNaN(e.getTime())?null:P(e)}function ke(n){let e=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(n);return e?ge(`${e[1]}-${e[2].padStart(2,"0")}-${e[3].padStart(2,"0")}`):null}function He(n){let e=String(n).replace(/[,\s]/g,"");return/^-?(\d+\.?\d*|\.\d+)$/.test(e)?e:null}function Fe(n){let e=n.trim();if(/\s/.test(e))return null;let r=/^https?:\/\//i.test(e)?e:`https://${e}`;try{let t=new URL(r),o=t.hostname.split(".");return o.length>1&&o.every(Boolean)&&!t.username&&!t.password?r:null}catch(t){return null}}function ye(n,e,r){return e!==void 0&&n.length>e?`${r} must be ${U(e)} or fewer.`:null}function J(n,e,r,t){if(n==null)return null;if(typeof n!="object"||Array.isArray(n))return`${t} must be an object of its parts.`;for(let[o,a]of Object.entries(n)){if(!e.includes(o))return`${t} has no part "${o}".`;if(typeof a!="string")return`${r(o)} must be text.`}return null}function De(n,e,r=be()){var u,c,h;let t=n.label||n.name,o=fe(n);switch(n.type){case"APPROVAL":return e!=null&&typeof e!="boolean"&&e!=="on"?`${t} must be true or false.`:n.required&&!e?"Check the box to continue.":null;case"CHOOSE_SEVERAL":if(!Array.isArray(e)||e.length===0){if(n.required)return"Choose at least one.";if(e==null||Array.isArray(e))return null}return Z("CHOOSE_SEVERAL",e,n.options,t);case"NAME":{let d=typeof n.options=="object"&&n.options!==null?n.options:{},m=d.parts||S,s=f=>f==="single"?t:R(f,d.partLabels),p=J(e,m,s,t);if(p)return p;let y=e,b=F(d,n.required);for(let f of m){let g=y==null?void 0:y[f],E=s(f);if(b.includes(f)&&(!g||String(g).trim()===""))return`${E} is required.`;let x=ye(String(g!=null?g:""),D(f),E);if(x)return x}return null}case"PHONE":{let d=m=>m==="extension"?O(n.validation):t;return(u=J(e,z(n.validation),d,t))!=null?u:he(e,n.validation,n.required,t)}case"ADDRESS":{let d=n.options,m=s=>C(s,d==null?void 0:d.partLabels);return(c=J(e,w(d),m,t))!=null?c:de(e,d,n.required)}}let a=n.type==="CHOOSE_ONE"?"Choose an answer.":`${t} is required.`;if(e==null)return n.required?a:null;if(typeof e!="string"&&!(n.type==="NUMBER"&&typeof e=="number"))return n.type==="NUMBER"?`${t} must be a number.`:`${t} must be text.`;let l=String(e);if(l.trim()==="")return n.required?a:null;let i=ye(l,(h=V(n))!=null?h:B[n.type],t);if(i)return i;switch(n.type){case"CHOOSE_ONE":return Z("CHOOSE_ONE",e,n.options,t);case"DATE":{let d=ge(l);return d?o.minDate==="today"&&d<r.earliest?`${t} must be today or in the future.`:o.maxDate==="today"&&d>r.latest?`${t} must be today or in the past.`:null:`${t} must be a real date.`}case"DATE_OF_BIRTH":{let[d="",m="",s=""]=l.split("-");if(!m.trim())return`${t} must include a month.`;if(!s.trim())return`${t} must include a day.`;if(!d.trim())return`${t} must include a year.`;if(!/^\d{4}$/.test(d))return"Year must include 4 numbers.";let p=ke(l);return p?p>=r.latest?`${t} must be in the past.`:null:`${t} must be a real date.`}case"NUMBER":{let{min:d,max:m,integer:s}=o,p=Math.min(Math.max(10,d!=null?d:-1/0),m!=null?m:1/0),y=He(e);if(y===null)return`${t} must be a ${s?"whole ":""}number, like ${p}.`;let b=Number(y);return s&&!Number.isInteger(b)?`${t} must be a whole number, like ${p}.`:d!==void 0&&b<d||m!==void 0&&b>m?d!==void 0&&m!==void 0?`${t} must be between ${d} and ${m}.`:d!==void 0?`${t} must be ${d} or more.`:`${t} must be ${m} or ${s?"fewer":"less"}.`:null}case"WEBSITE":return Fe(l)?null:`${t} must be a web address, like example.com.`;case"EMAIL":return Ie(l.trim())?null:`${t} must be an email address, like name@example.com.`;default:return null}}function xe(n,e,r=be()){let t={};for(let o of n){let a=De(o,Re(e,o.name),r);a&&(t[o.name]=a)}return t}function Re(n,e){return Object.prototype.hasOwnProperty.call(n,e)?n[e]:void 0}var Ee=[{value:"AL",label:"Alabama"},{value:"AK",label:"Alaska"},{value:"AS",label:"American Samoa"},{value:"AZ",label:"Arizona"},{value:"AR",label:"Arkansas"},{value:"CA",label:"California"},{value:"CO",label:"Colorado"},{value:"CT",label:"Connecticut"},{value:"DE",label:"Delaware"},{value:"DC",label:"District of Columbia"},{value:"FL",label:"Florida"},{value:"GA",label:"Georgia"},{value:"GU",label:"Guam"},{value:"HI",label:"Hawaii"},{value:"ID",label:"Idaho"},{value:"IL",label:"Illinois"},{value:"IN",label:"Indiana"},{value:"IA",label:"Iowa"},{value:"KS",label:"Kansas"},{value:"KY",label:"Kentucky"},{value:"LA",label:"Louisiana"},{value:"ME",label:"Maine"},{value:"MD",label:"Maryland"},{value:"MA",label:"Massachusetts"},{value:"MI",label:"Michigan"},{value:"MN",label:"Minnesota"},{value:"MS",label:"Mississippi"},{value:"MO",label:"Missouri"},{value:"MT",label:"Montana"},{value:"NE",label:"Nebraska"},{value:"NV",label:"Nevada"},{value:"NH",label:"New Hampshire"},{value:"NJ",label:"New Jersey"},{value:"NM",label:"New Mexico"},{value:"NY",label:"New York"},{value:"NC",label:"North Carolina"},{value:"ND",label:"North Dakota"},{value:"MP",label:"Northern Mariana Islands"},{value:"OH",label:"Ohio"},{value:"OK",label:"Oklahoma"},{value:"OR",label:"Oregon"},{value:"PA",label:"Pennsylvania"},{value:"PR",label:"Puerto Rico"},{value:"RI",label:"Rhode Island"},{value:"SC",label:"South Carolina"},{value:"SD",label:"South Dakota"},{value:"TN",label:"Tennessee"},{value:"TX",label:"Texas"},{value:"UT",label:"Utah"},{value:"VT",label:"Vermont"},{value:"VI",label:"U.S. Virgin Islands"},{value:"VA",label:"Virginia"},{value:"WA",label:"Washington"},{value:"WV",label:"West Virginia"},{value:"WI",label:"Wisconsin"},{value:"WY",label:"Wyoming"}];var qe={single:"name",first:"given-name",middle:"additional-name",last:"family-name"},ze={line1:"address-line1",line2:"address-line2",city:"address-level2",region:"address-level1",postalCode:"postal-code"},Be=[["month","Month",2,"bday-month"],["day","Day",2,"bday-day"],["year","Year",4,"bday-year"]],Ve=n=>{let[e,r,t]=n.map(a=>a.value.trim());if(!e&&!r&&!t)return"";let o=a=>/^\d$/.test(a)?`0${a}`:a;return`${t}-${o(e)}-${o(r)}`},A=(n,e,r,t)=>n.setAttribute("aria-describedby",[e,t,r].flatMap(o=>o?[o.id]:[]).join(" ")),Ue=0,M=class extends Error{constructor(e){super(e),this.name="InactiveFormError"}},I=class extends Error{constructor(e){super(e),this.name="HostedOnlyFormError"}},k=class{constructor(e,r){this.formDefinition=null;this.fieldElements=new Map;this.statusEl=null;this.formEl=null;this.submitButton=null;this.instanceId=`canopy-${Ue++}`;this.container=e,this.options=r}async init(){try{this.container.classList.add("canopy-root");let e=await this.fetchDefinition();this.formDefinition=e,this.render(e)}catch(e){if(console.error(e),e instanceof M){this.renderInactive();return}if(e instanceof I){this.renderHostedOnly();return}this.renderError("Unable to load form. Please try again later.")}}async fetchDefinition(){var o;let e=this.options.baseUrl||"",r=this.options.formId||((o=this.formDefinition)==null?void 0:o.formId);if(!r)throw new Error("Form configuration error: no formId");let t=await fetch(`${e}/api/embed/${r}`,{method:"GET",credentials:"omit"});if(!t.ok){if(t.status===403)try{let a=await t.json();if((a==null?void 0:a.code)==="FORM_INACTIVE")throw new M(a.error||"Form is inactive");if((a==null?void 0:a.code)==="FORM_HOSTED_ONLY")throw new I(a.error||"Form is only available at its hosted URL")}catch(a){if(a instanceof M||a instanceof I)throw a}throw new Error("Failed to load form definition")}return t.json()}renderFromDefinition(e){this.container.classList.add("canopy-root"),this.formDefinition=e,this.render(e)}render(e){this.container.innerHTML="",this.fieldElements.clear();let r=re(e.defaultTheme,this.options.themeOverrides);ae(this.container,r),ie([r.bodyFont,r.titleFont,r.labelFont],this.options.baseUrl||""),!r.bodyFont&&!r.titleFont&&!r.labelFont&&se(r.fontUrl),this.container.classList.remove("canopy-density-compact","canopy-density-normal","canopy-density-comfortable"),this.container.classList.add(oe(r));let t=e.fields&&e.fields.length>0,o=e.title||e.description;if(!t&&!o){this.renderSkeleton();return}if(e.title||e.description){let p=document.createElement("div");if(p.className="canopy-header",e.title){let y=document.createElement("h2");y.className="canopy-title",y.textContent=e.title,p.appendChild(y)}if(e.description){let y=document.createElement("p");y.className="canopy-description",y.textContent=e.description,p.appendChild(y)}this.container.appendChild(p)}let a=document.createElement("div");a.className="canopy-status",a.setAttribute("role","alert"),a.setAttribute("aria-live","assertive"),this.statusEl=a;let l=document.createElement("form");l.className="canopy-form",l.noValidate=!0,l.addEventListener("submit",p=>this.handleSubmit(p)),this.formEl=l,e.fields.forEach(p=>{let{wrapper:y,input:b,errorEl:f}=this.createField(p);y&&(y.dataset.fieldName=p.name,l.appendChild(y)),this.fieldElements.set(p.name,{input:b,errorEl:f})}),this.options.preview&&(l.setAttribute("autocomplete","off"),l.querySelectorAll("input, select, textarea").forEach(p=>p.setAttribute("autocomplete","off")));let i=document.createElement("button");i.type="submit",i.className="canopy-submit",i.textContent=r.buttonText||"Submit",this.options.preview&&(i.classList.add("canopy-submit-preview"),i.setAttribute("data-preview-tooltip","For preview only. No submission will be created"),i.dataset.align=r.buttonAlign);let u=getComputedStyle(this.container),c=u.getPropertyValue("--canopy-primary").trim()||"#0ea5e9",h=u.getPropertyValue("--canopy-button-text").trim()||"#ffffff",d=u.getPropertyValue("--canopy-radius").trim()||"8px",m=u.getPropertyValue("--canopy-button-width").trim()||"100%";i.style.cssText=`
      display: block !important;
      width: ${m} !important;
      box-sizing: border-box !important;
      border: none !important;
      border-radius: ${d} !important;
      padding: 10px 16px !important;
      font-family: var(--canopy-font, inherit) !important;
      font-size: var(--canopy-font-size, 16px) !important;
      font-weight: 600 !important;
      background: ${c} !important;
      background-color: ${c} !important;
      color: ${h} !important;
      cursor: pointer !important;
      min-height: 40px !important;
    `,this.submitButton=i;let s=document.createElement("div");s.className="canopy-form-actions",s.appendChild(i),l.appendChild(s),this.container.appendChild(a),this.container.appendChild(l)}createField(e){var d,m;let r=`${this.instanceId}-${e.name}`,t=document.createElement("div");t.className="canopy-field";let o=document.createElement("label");if(o.className="canopy-label",o.dataset.fieldPart="label",o.htmlFor=r,o.textContent=e.label||e.name,e.required){let s=document.createElement("span");s.className="canopy-required",s.textContent=" *",s.setAttribute("aria-hidden","true"),o.appendChild(s)}let a;switch(e.type){case"TEXTAREA":{let s=document.createElement("textarea");s.className="canopy-textarea";let p=V(e);s.rows=p?Math.min(Math.max(Math.ceil(p/60),4),15):5,a=s;break}case"CHOOSE_ONE":{if(ue(e.options))return this.createChoiceGroup(e,t,o,r,"radio");let s=$(e.options),p=N(e.options),y=document.createElement("select");y.className="canopy-select";let b=document.createElement("option");if(b.value="",b.textContent=j,b.disabled=!0,b.selected=!0,y.appendChild(b),s.forEach(f=>{let g=document.createElement("option");g.value=f.value,g.textContent=f.label,y.appendChild(g)}),p){let f=document.createElement("option");f.value=L,f.textContent=q,y.appendChild(f)}if(a=y,p){let f=this.createOtherInput(e);y.addEventListener("change",()=>{y.value===L?(f.style.setProperty("display","block","important"),e.required&&(f.required=!0)):(f.style.setProperty("display","none","important"),f.required=!1,f.value="")}),y.__otherInput=f}break}case"APPROVAL":{let s=document.createElement("label");s.className="canopy-choice";let p=document.createElement("input");p.type="checkbox",p.id=r,p.name=e.name,e.required&&p.setAttribute("aria-required","true"),p.addEventListener("change",()=>{p.setCustomValidity("")}),s.appendChild(p);let y=document.createElement("span");if(y.dataset.fieldPart="label",y.textContent=e.label||e.name,e.required){let g=document.createElement("span");g.className="canopy-required",g.textContent=" *",g.setAttribute("aria-hidden","true"),y.appendChild(g)}s.appendChild(y),t.appendChild(s);let b=this.createHelpText(e,r);b&&t.appendChild(b);let f=document.createElement("span");return f.className="canopy-error",f.id=`${r}-error`,t.appendChild(f),A(p,b,f),p.setAttribute("aria-invalid","false"),{wrapper:t,input:p,errorEl:f}}case"CHOOSE_SEVERAL":return this.createChoiceGroup(e,t,o,r,"checkbox");case"EMAIL":{let s=document.createElement("input");s.type="text",s.className="canopy-input",s.setAttribute("inputmode","email"),s.setAttribute("autocomplete","email"),s.setAttribute("autocapitalize","none"),s.setAttribute("autocorrect","off"),s.spellcheck=!1,a=s;break}case"WEBSITE":{let s=document.createElement("input");s.type="text",s.className="canopy-input",s.setAttribute("inputmode","url"),s.setAttribute("autocomplete","url"),s.setAttribute("autocapitalize","none"),s.setAttribute("autocorrect","off"),s.spellcheck=!1,a=s;break}case"DATE":{let s=document.createElement("input");s.type="date",s.className="canopy-input",((d=e.validation)==null?void 0:d.minDate)==="today"&&(s.min=P()),((m=e.validation)==null?void 0:m.maxDate)==="today"&&(s.max=P()),a=s;break}case"NUMBER":{let s=document.createElement("input");s.type="text",s.className="canopy-input",s.spellcheck=!1;let p=e.validation;(p==null?void 0:p.min)!==void 0&&p.min<0||s.setAttribute("inputmode",p!=null&&p.integer?"numeric":"decimal"),a=s;break}case"NAME":return this.createNameField(e);case"ADDRESS":return this.createAddressField(e);case"DATE_OF_BIRTH":return this.createDateOfBirthField(e);case"PHONE":return this.createPhoneField(e);default:{let s=document.createElement("input");s.type="text",s.className="canopy-input",a=s}}a.id=r,a.name=e.name,a.dataset.fieldPart="input",a.setAttribute("aria-invalid","false"),e.required&&a.setAttribute("aria-required","true");let l=B[e.type];l&&(a instanceof HTMLInputElement||a instanceof HTMLTextAreaElement)&&(a.maxLength=l),a.addEventListener("input",()=>{a.setCustomValidity("")});let i=document.createElement("span");i.className="canopy-error",i.id=`${r}-error`;let u=this.createHelpText(e,r);t.appendChild(o),u&&t.appendChild(u),t.appendChild(a);let c=V(e),h=c&&a instanceof HTMLTextAreaElement?this.addCharacterCount(t,a,c,r):void 0;return A(a,u,i,h),a.__otherInput&&t.appendChild(a.__otherInput),t.appendChild(i),{wrapper:t,input:a,errorEl:i}}createHelpText(e,r){if(!e.helpText)return null;let t=document.createElement("p");return t.className="canopy-help-text",t.id=`${r}-help`,t.textContent=e.helpText,t}addCharacterCount(e,r,t,o){let a=document.createElement("p");a.className="canopy-visually-hidden",a.id=`${o}-limit`,a.textContent=`You can enter up to ${U(t)}`;let l=document.createElement("p");l.className="canopy-count",l.setAttribute("aria-hidden","true");let i=document.createElement("p");i.className="canopy-visually-hidden",i.setAttribute("aria-live","polite");let u=()=>{let h=t-r.value.length;l.textContent=`You have ${U(Math.abs(h))} ${h<0?"too many":"remaining"}`,l.toggleAttribute("data-over",h<0)},c;return r.addEventListener("input",()=>{u(),clearTimeout(c),c=setTimeout(()=>i.textContent=l.textContent,1e3)}),u(),e.append(a,l,i),a}createChoiceGroup(e,r,t,o,a){let l=$(e.options),i=document.createElement("div");i.className="canopy-choices",a==="radio"&&l.length===2&&!N(e.options)&&i.classList.add("canopy-choices-inline"),i.setAttribute("data-choice-group",e.name),a==="radio"&&i.setAttribute("data-choice-one","");let u=()=>{var s;return(s=i.querySelector("input"))==null?void 0:s.setCustomValidity("")},c=(s,p,y)=>{let b=document.createElement("label");b.className="canopy-choice",b.dataset.fieldPart=y;let f=document.createElement("input");f.type=a,f.name=e.name,f.value=s,f.addEventListener("change",u);let g=document.createElement("span");return g.textContent=p,b.append(f,g),i.appendChild(b),f};if(l.forEach((s,p)=>c(s.value,s.label,`option-${p}`)),N(e.options)){let s=c(L,q,"option-other"),p=this.createOtherInput(e);p.dataset.choiceOther=e.name,p.addEventListener("input",u),i.addEventListener("change",()=>{s.checked?p.style.display==="none"&&(p.style.setProperty("display","block","important"),p.focus()):(p.style.setProperty("display","none","important"),p.value="")}),i.appendChild(p)}let h=document.createElement("input");h.type="hidden",h.id=o,h.name=e.name,t.id=`${o}-label`,i.setAttribute("role",a==="radio"?"radiogroup":"group"),i.setAttribute("aria-labelledby",t.id);let d=this.createHelpText(e,o);r.appendChild(t),d&&r.appendChild(d),r.appendChild(i);let m=document.createElement("span");return m.className="canopy-error",m.id=`${o}-error`,r.appendChild(m),A(i,d,m),h.setAttribute("aria-invalid","false"),{wrapper:r,input:h,errorEl:m}}createOtherInput(e){let r=document.createElement("input");return r.type="text",r.className="canopy-input canopy-choice-other",r.name=`${e.name}_other`,r.placeholder="Please specify...",r.maxLength=200,r.setAttribute("aria-label",`${e.label||e.name}: ${q}`),r.style.setProperty("display","none","important"),r.addEventListener("input",()=>{r.setCustomValidity("")}),r}createNameField(e){let r=`${this.instanceId}-${e.name}`,t=document.createElement("div");t.className="canopy-field canopy-name-group",t.setAttribute("role","group");let o=e.options||{},a=ce(o.parts||S),l=F(o,e.required),i=e.label||G,u=a.includes("single"),c=this.createHelpText(e,r);if(u)t.setAttribute("aria-label",i);else{let s=document.createElement("span");s.id=`${r}-group-label`,s.className="canopy-label",s.dataset.fieldPart="label",s.textContent=i,t.appendChild(s),c&&t.appendChild(c),t.setAttribute("aria-labelledby",s.id)}let h=document.createElement("div");h.className="canopy-name-parts";let d=document.createElement("input");d.type="hidden",d.id=r,d.name=e.name;let m=document.createElement("span");return m.className="canopy-error",m.id=`${r}-error`,a.forEach(s=>{let p=document.createElement("div");p.className=s==="middleInitial"?"canopy-name-part canopy-name-part-initial":"canopy-name-part";let y=document.createElement("label");y.className=u?"canopy-label":"canopy-name-part-label";let b=`${r}-${s}`;y.htmlFor=b,y.textContent=u?i:R(s,o.partLabels),y.dataset.fieldPart=u?"label":`label-${s}`;let f=l.includes(s);if(f){let x=document.createElement("span");x.className="canopy-required",x.textContent=" *",x.setAttribute("aria-hidden","true"),y.appendChild(x)}let g=document.createElement("input");g.type="text",g.className="canopy-input",g.id=b,g.name=`${e.name}.${s}`,g.setAttribute("data-name-part",s),g.setAttribute("data-name-field",e.name),g.maxLength=D(s);let E=qe[s];E&&g.setAttribute("autocomplete",E),f&&g.setAttribute("aria-required","true"),g.addEventListener("input",()=>{h.querySelectorAll("input[data-name-part]").forEach(x=>x.setCustomValidity(""))}),p.appendChild(y),u&&c&&p.appendChild(c),p.appendChild(g),h.appendChild(p)}),t.appendChild(h),A(t,c,m),t.appendChild(m),{wrapper:t,input:d,errorEl:m}}createAddressField(e){let r=`${this.instanceId}-${e.name}`,t=e.options||{},o=document.createElement("div");o.className="canopy-field canopy-address-group",o.setAttribute("role","group"),o.setAttribute("aria-labelledby",`${r}-group-label`);let a=document.createElement("span");a.id=`${r}-group-label`,a.className="canopy-label",a.dataset.fieldPart="label",a.textContent=e.label||"Address",o.appendChild(a);let l=this.createHelpText(e,r);l&&o.appendChild(l);let i=document.createElement("div");i.className="canopy-address-parts";let u=document.createElement("input");u.type="hidden",u.id=r,u.name=e.name;let c=document.createElement("span");c.className="canopy-error",c.id=`${r}-error`;let h={postalCode:{maxlength:"10",inputmode:"numeric"}},d=X(t,e.required);return w(t).forEach(m=>{let s=d.includes(m),p=document.createElement("div");p.className=`canopy-address-part canopy-address-part-${m}`;let y=document.createElement("label");y.className="canopy-address-part-label";let b=`${r}-${m}`;if(y.htmlFor=b,y.textContent=C(m,t.partLabels),y.dataset.fieldPart=`label-${m}`,s){let g=document.createElement("span");g.className="canopy-required",g.textContent=" *",g.setAttribute("aria-hidden","true"),y.appendChild(g)}let f;if(m==="region"){let g=document.createElement("select");g.className="canopy-select";let E=document.createElement("option");E.value="",E.textContent=j,g.appendChild(E),Ee.forEach(x=>{let W=document.createElement("option");W.value=x.value,W.textContent=x.label,g.appendChild(W)}),g.addEventListener("change",()=>{i.querySelectorAll("input[data-address-part], select[data-address-part]").forEach(x=>x.setCustomValidity(""))}),f=g}else{let g=document.createElement("input");g.type="text",g.className="canopy-input",g.maxLength=_,h[m]&&Object.entries(h[m]).forEach(([E,x])=>g.setAttribute(E,x)),g.addEventListener("input",()=>{i.querySelectorAll("input[data-address-part], select[data-address-part]").forEach(E=>E.setCustomValidity(""))}),f=g}f.id=b,f.setAttribute("autocomplete",ze[m]),f.setAttribute("data-address-part",m),f.setAttribute("data-address-field",e.name),s&&f.setAttribute("aria-required","true"),p.appendChild(y),p.appendChild(f),i.appendChild(p)}),o.appendChild(i),A(o,l,c),o.appendChild(c),{wrapper:o,input:u,errorEl:c}}createDateOfBirthField(e){let r=`${this.instanceId}-${e.name}`,t=document.createElement("div");t.className="canopy-field canopy-dob-group",t.setAttribute("role","group");let o=document.createElement("span");if(o.id=`${r}-group-label`,o.className="canopy-label",o.dataset.fieldPart="label",o.textContent=e.label||e.name,e.required){let c=document.createElement("span");c.className="canopy-required",c.textContent=" *",c.setAttribute("aria-hidden","true"),o.appendChild(c)}t.appendChild(o),t.setAttribute("aria-labelledby",o.id);let a=this.createHelpText(e,r);a&&t.appendChild(a);let l=document.createElement("div");l.className="canopy-dob-parts";let i=document.createElement("input");i.type="hidden",i.id=r,i.name=e.name;let u=document.createElement("span");return u.className="canopy-error",u.id=`${r}-error`,Be.forEach(([c,h,d,m])=>{let s=document.createElement("div");s.className=`canopy-dob-part canopy-dob-part-${c}`;let p=`${r}-${c}`,y=document.createElement("label");y.className="canopy-dob-part-label",y.htmlFor=p,y.textContent=h;let b=document.createElement("input");b.type="text",b.className="canopy-input",b.id=p,b.name=`${e.name}.${c}`,b.maxLength=d,b.setAttribute("inputmode","numeric"),b.setAttribute("autocomplete",m),b.setAttribute("data-dob-part",c),b.setAttribute("data-dob-field",e.name),e.required&&b.setAttribute("aria-required","true"),b.addEventListener("input",()=>this.partsOf(e.name).forEach(f=>f.setCustomValidity(""))),s.appendChild(y),s.appendChild(b),l.appendChild(s)}),t.appendChild(l),A(t,a,u),t.appendChild(u),{wrapper:t,input:i,errorEl:u}}createPhoneField(e){let r=`${this.instanceId}-${e.name}`,t=document.createElement("div");t.className="canopy-field";let o=document.createElement("label");if(o.className="canopy-label",o.dataset.fieldPart="label",o.htmlFor=`${r}-number`,o.textContent=e.label||e.name,e.required){let d=document.createElement("span");d.className="canopy-required",d.textContent=" *",d.setAttribute("aria-hidden","true"),o.appendChild(d)}t.appendChild(o);let a=this.createHelpText(e,r);a&&t.appendChild(a);let l=document.createElement("input");l.type="hidden",l.id=r,l.name=e.name;let i=document.createElement("span");i.className="canopy-error",i.id=`${r}-error`;let u=document.createElement("div");u.className="canopy-phone-parts";let c=d=>{let m=document.createElement("input");return m.className="canopy-input",m.id=`${r}-${d}`,m.name=`${e.name}.${d}`,m.setAttribute("data-phone-field",e.name),m.setAttribute("data-phone-part",d),m.addEventListener("input",()=>this.partsOf(e.name).forEach(s=>s.setCustomValidity(""))),m},h=c("number");if(h.type="tel",h.maxLength=K,h.setAttribute("autocomplete","tel"),h.dataset.fieldPart="input",e.required&&h.setAttribute("aria-required","true"),A(h,a,i),u.appendChild(h),z(e.validation).includes("extension")){o.id=`${r}-label`,t.setAttribute("role","group"),t.setAttribute("aria-labelledby",o.id);let d=c("extension");d.type="text",d.maxLength=me,d.setAttribute("inputmode","numeric"),d.setAttribute("autocomplete","tel-extension"),A(d,null,i);let m=document.createElement("span");m.className="canopy-phone-extension";let s=document.createElement("label");s.className="canopy-phone-extension-label",s.dataset.fieldPart="label-extension",s.htmlFor=d.id,s.textContent=O(e.validation),m.append(s,d),u.appendChild(m)}return t.appendChild(u),t.appendChild(i),{wrapper:t,input:l,errorEl:i}}partsOf(e){return this.container.querySelectorAll(`input[data-name-field="${e}"], input[data-address-field="${e}"], select[data-address-field="${e}"], input[data-dob-field="${e}"], input[data-phone-field="${e}"]`)}collectValues(){let e={};return this.fieldElements.forEach((r,t)=>{var o;if(r.input instanceof HTMLInputElement)if(r.input.type==="checkbox")e[t]=r.input.checked;else if(r.input.type==="hidden"){let a=this.container.querySelector(`[data-choice-group="${t}"]`),l=this.container.querySelectorAll(`input[data-dob-field="${t}"]`),i=this.container.querySelectorAll(`input[data-phone-field="${t}"]`);if(l.length>0)e[t]=Ve([...l]);else if(i.length>0)e[t]=Object.fromEntries([...i].map(u=>[u.dataset.phonePart,u.value]));else if(a){let u=[];a.querySelectorAll("input:checked").forEach(c=>{var d;if(c.value!==L){u.push(c.value);return}let h=(d=a.querySelector("[data-choice-other]"))==null?void 0:d.value.trim();h&&u.push(h)}),e[t]=a.hasAttribute("data-choice-one")?(o=u[0])!=null?o:"":u}else{let u=this.container.querySelectorAll(`input[data-name-field="${t}"]`);if(u.length>0){let c={};u.forEach(h=>{let d=h,m=d.getAttribute("data-name-part");m&&(c[m]=d.value)}),e[t]=c}else{let c=this.container.querySelectorAll(`input[data-address-field="${t}"], select[data-address-field="${t}"]`);if(c.length>0){let h={};c.forEach(d=>{let m=d.getAttribute("data-address-part");m&&(h[m]=d.value)}),e[t]=h}else e[t]=r.input.value}}}else e[t]=r.input.value;else r.input instanceof HTMLSelectElement&&r.input.value===L&&r.input.__otherInput?e[t]=r.input.__otherInput.value:e[t]=r.input.value}),e}findFailingInput(e){var u;let r=[...this.container.querySelectorAll(`input[data-dob-field="${e}"]`)];if(r.length>0){let[c,,h]=r;return(u=r.find(d=>!d.value.trim()))!=null?u:/^\d{4}$/.test(h.value.trim())?c:h}let[t,o]=this.container.querySelectorAll(`input[data-phone-field="${e}"]`);if(t)return o!=null&&o.value.trim()&&Y(t.value)?o:t;let a=this.container.querySelectorAll(`input[data-name-field="${e}"]`),l=c=>c.getAttribute("aria-required")==="true"&&!c.value.trim()||c instanceof HTMLInputElement&&c.maxLength>0&&c.value.length>c.maxLength;if(a.length>0){for(let c of a)if(l(c))return c;return a[0]}let i=this.container.querySelectorAll(`input[data-address-field="${e}"], select[data-address-field="${e}"]`);if(i.length>0){for(let c of i)if(l(c))return c;for(let c of i)if(c.getAttribute("data-address-part")==="postalCode")return c;return i[0]}return null}showErrors(e){this.fieldElements.forEach((t,o)=>{let a=e[o]||"";if(t.input.type==="hidden"){let l=this.container.querySelector(`[data-choice-group="${o}"]`);if(l){let i=l.querySelector("input");i&&i.setCustomValidity(a)}else{let i=a?this.findFailingInput(o):null;i?i.setCustomValidity(a):this.partsOf(o).forEach(u=>u.setCustomValidity(""))}}else t.input.setCustomValidity(a);t.errorEl.textContent=a,t.input.setAttribute("aria-invalid",a?"true":"false")});let r=Object.keys(e);if(r.length>0){let t=this.fieldElements.get(r[0]);if(t)if(t.input.type==="hidden"){let o=this.container.querySelector(`[data-choice-group="${r[0]}"]`);if(o){let a=o.querySelector("input");a&&(a.reportValidity(),a.focus())}else{let a=this.findFailingInput(r[0]);a&&(a.reportValidity(),a.focus())}}else t.input.reportValidity(),t.input.focus()}}setStatus(e,r){this.statusEl&&(this.statusEl.textContent=e,this.statusEl.className=`canopy-status canopy-status-${r}`)}async handleSubmit(e){var o,a,l;if(e.preventDefault(),!this.formDefinition)return;this.setStatus("","info"),this.fieldElements.forEach((i,u)=>{if(i.input.setCustomValidity(""),i.input.type==="hidden"){let c=this.container.querySelector(`[data-choice-group="${u}"]`);if(c){let h=c.querySelector("input");h&&h.setCustomValidity("")}else this.partsOf(u).forEach(h=>h.setCustomValidity(""))}});let r=this.collectValues(),t=xe(this.formDefinition.fields,r);if(this.showErrors(t),Object.keys(t).length>0){let i=Object.keys(t).length;this.setStatus(`Please fix ${i} field${i>1?"s":""} to continue.`,"error");return}if(!this.options.preview){this.submitButton&&(this.submitButton.disabled=!0,this.submitButton.textContent="Submitting...",this.submitButton.style.opacity="0.6",this.submitButton.style.cursor="not-allowed");try{let i=this.options.baseUrl||"",u=this.options.formId||((o=this.formDefinition)==null?void 0:o.formId);if(!u){this.setStatus("Form configuration error.","error");return}let c=await fetch(`${i}/api/embed/${u}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(r)}),h=await c.json();if(!c.ok){h!=null&&h.fields&&this.showErrors(h.fields),this.setStatus((h==null?void 0:h.error)||"Submission failed.","error");return}if(this.formDefinition.redirectUrl){window.location.href=this.formDefinition.redirectUrl;return}e.target.reset(),this.renderSuccess(this.formDefinition.successMessage||"Thanks for your submission!")}catch(i){console.error(i),this.setStatus("Submission failed. Please try again.","error")}finally{if(this.submitButton){this.submitButton.disabled=!1;let i=((l=(a=this.formDefinition)==null?void 0:a.defaultTheme)==null?void 0:l.buttonText)||"Submit";this.submitButton.textContent=i,this.submitButton.style.opacity="1",this.submitButton.style.cursor="pointer"}}}}renderSuccess(e){this.statusEl&&(this.statusEl.textContent="",this.statusEl.className="canopy-status"),this.formEl&&(this.formEl.style.display="none");let r=this.container.querySelector(".canopy-success");r&&r.remove();let t=document.createElement("div");t.className="canopy-success",t.setAttribute("role","status"),t.setAttribute("aria-live","polite");let o=document.createElement("div");o.className="canopy-success-icon",o.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',t.appendChild(o);let a=document.createElement("p");a.className="canopy-success-message",a.textContent=e,t.appendChild(a);let l=document.createElement("button");l.type="button",l.className="canopy-success-reset",l.textContent="Submit another response",l.addEventListener("click",()=>{this.formDefinition&&this.render(this.formDefinition)}),t.appendChild(l),this.container.appendChild(t)}renderSkeleton(){this.container.innerHTML="";let e=document.createElement("div");e.className="canopy-skeleton";let r=[{labelW:"30%",type:"input"},{labelW:"45%",type:"input"},{labelW:"25%",type:"textarea"}],t=0,o=document.createElement("div");o.className="canopy-skeleton-bar canopy-skeleton-title",o.style.animationDelay=`${t}s`,e.appendChild(o),t+=.15;let a=document.createElement("div");a.className="canopy-skeleton-bar canopy-skeleton-desc",a.style.animationDelay=`${t}s`,e.appendChild(a),t+=.15;for(let i of r){let u=document.createElement("div");u.className="canopy-skeleton-field";let c=document.createElement("div");c.className="canopy-skeleton-bar canopy-skeleton-label",c.style.width=i.labelW,c.style.animationDelay=`${t}s`,u.appendChild(c),t+=.1;let h=document.createElement("div");h.className=`canopy-skeleton-bar canopy-skeleton-${i.type}`,h.style.animationDelay=`${t}s`,u.appendChild(h),t+=.15,e.appendChild(u)}let l=document.createElement("div");l.className="canopy-skeleton-bar canopy-skeleton-button",l.style.animationDelay=`${t}s`,e.appendChild(l),this.container.appendChild(e)}renderError(e){this.container.innerHTML="";let r=document.createElement("div");r.className="canopy-status canopy-status-error",r.textContent=e,this.container.appendChild(r)}renderInactive(){this.container.innerHTML="";let e=document.createElement("div");e.className="canopy-inactive",e.setAttribute("role","status");let r=document.createElement("h2");r.className="canopy-inactive-heading",r.textContent="Form Not Available",e.appendChild(r);let t=document.createElement("p");t.className="canopy-inactive-body",t.textContent="This form is not currently accepting responses. Please contact the form owner if you believe this is an error.",e.appendChild(t),this.container.appendChild(e)}renderHostedOnly(){this.container.innerHTML="";let e=document.createElement("div");e.className="canopy-inactive",e.setAttribute("role","status");let r=document.createElement("h2");r.className="canopy-inactive-heading",r.textContent="Form Not Available",e.appendChild(r);let t=document.createElement("p");t.className="canopy-inactive-body",t.textContent="This form is only available at its hosted URL and cannot be embedded. Please contact the form owner.",e.appendChild(t),this.container.appendChild(e)}};var ve=`
.canopy-root {
  font-family: var(--canopy-font, inherit);
  font-size: var(--canopy-font-size, 16px);
  color: var(--canopy-text, #18181b);
  background: var(--canopy-bg, #ffffff);
  padding: 4px;
  --canopy-title-font: var(--canopy-font, inherit);
  --canopy-label-font: var(--canopy-font, inherit);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}

.canopy-form {
  display: grid;
  gap: 16px;
}

.canopy-form-actions {
  display: flex;
  justify-content: var(--canopy-button-align, left);
}

/* Admin preview only: instant tooltip pinned above the Submit button.
   Class + data-attribute are added by the embed when options.preview is true,
   so this never reaches production embeds. It lines up with the button's
   own alignment so it stays inside the form, and sits above the preview's
   marks and outlines. */
.canopy-root .canopy-submit-preview {
  position: relative;
}

.canopy-root .canopy-submit-preview::after {
  content: attr(data-preview-tooltip);
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 10px;
  background: #18181b;
  color: #fafafa;
  font-family: var(--canopy-font, inherit);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  border-radius: 4px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms ease-out;
  z-index: 3;
}

.canopy-root .canopy-submit-preview::before {
  content: "";
  position: absolute;
  bottom: calc(100% + 2px);
  left: 50%;
  transform: translateX(-50%);
  border: 4px solid transparent;
  border-top-color: #18181b;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms ease-out;
  z-index: 3;
}

.canopy-root .canopy-submit-preview[data-align="left"]::after {
  left: 0;
  transform: none;
}

.canopy-root .canopy-submit-preview[data-align="right"]::after {
  left: auto;
  right: 0;
  transform: none;
}

.canopy-root .canopy-submit-preview:hover::after,
.canopy-root .canopy-submit-preview:focus-visible::after,
.canopy-root .canopy-submit-preview:hover::before,
.canopy-root .canopy-submit-preview:focus-visible::before {
  opacity: 1;
}

.canopy-density-compact .canopy-form {
  gap: 8px;
}

.canopy-density-comfortable .canopy-form {
  gap: 24px;
}

.canopy-field {
  display: grid;
  gap: 6px;
}

.canopy-label {
  font-family: var(--canopy-label-font, var(--canopy-font, inherit));
  font-size: var(--canopy-label-size, 18px);
  font-weight: var(--canopy-label-weight, 400);
  color: var(--canopy-label-color, var(--canopy-text, #18181b));
}

.canopy-required {
  color: var(--canopy-primary, #005F6A);
}

.canopy-root .canopy-input,
.canopy-root .canopy-textarea,
.canopy-root .canopy-select {
  display: block !important;
  width: 100%;
  box-sizing: border-box;
  border-radius: var(--canopy-radius, 8px);
  border: 1px solid var(--canopy-border, #e4e4e7) !important;
  padding: 10px 12px;
  font-family: var(--canopy-font, inherit);
  font-size: var(--canopy-font-size, 16px);
  background: var(--canopy-field-bg, #ffffff) !important;
  color: inherit;
  min-height: 40px;
  opacity: 1 !important;
  visibility: visible !important;
}

.canopy-root .canopy-textarea {
  min-height: 80px;
  resize: none;
}

.canopy-root .canopy-input:focus,
.canopy-root .canopy-textarea:focus,
.canopy-root .canopy-select:focus {
  outline: 2px solid var(--canopy-primary, #005F6A);
  outline-offset: 2px;
}

.canopy-root .canopy-input::placeholder,
.canopy-root .canopy-textarea::placeholder {
  color: var(--canopy-text, #18181b);
  opacity: 0.5;
}

/* Between a label and its box, as GOV.UK places hints: close under the
   label, with room before the box. */
.canopy-help-text {
  font-size: calc(var(--canopy-font-size, 16px) - 1px);
  color: var(--canopy-text, #18181b);
  margin: 0 0 4px;
  line-height: 1.4;
}

/* A Paragraph's character count, under its box; bold once it's over. */
.canopy-count {
  font-size: calc(var(--canopy-font-size, 16px) - 1px);
  color: var(--canopy-text, #18181b);
  margin: 0;
  line-height: 1.4;
}

.canopy-count[data-over] {
  font-weight: 700;
}

/* Errors show in native HTML5 validation popups, so their elements are
   hidden, kept in the DOM for screen readers, as is what only screen
   readers hear. */
.canopy-error,
.canopy-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* A box or radio button with its text: an Approval, or one of a choice's
   options. */
.canopy-choice {
  display: flex;
  align-items: center;
  gap: 8px;
}

.canopy-choices {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* Two short answers, Yes and No most often, side by side. */
.canopy-choices-inline {
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px 24px;
}

.canopy-name-parts {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.canopy-name-part {
  display: grid;
  gap: 4px;
  flex: 1 1 150px;
}

/* One or two characters: a full-width box would look like a mistake. */
.canopy-name-part-initial {
  flex: 0 0 4.5em;
}

.canopy-name-part-label {
  font-size: calc(var(--canopy-font-size, 16px) - 1px);
  font-weight: 500;
  color: var(--canopy-text, #18181b);
}

.canopy-address-parts {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.canopy-address-part {
  display: grid;
  gap: 4px;
  flex: 1 1 100%;
}

/* City, State, and ZIP share a row, wrapping on a narrow form. */
.canopy-address-part-city {
  flex: 2 1 10em;
}

.canopy-address-part-region {
  flex: 1 1 8em;
}

.canopy-address-part-postalCode {
  flex: 0 1 7em;
}

.canopy-address-part-label {
  font-size: calc(var(--canopy-font-size, 16px) - 1px);
  font-weight: 500;
  color: var(--canopy-text, #18181b);
}

/* The number takes the row, the extension a short box beside it with its
   label before it; on a narrow form the extension wraps under. */
.canopy-phone-parts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.canopy-root .canopy-phone-parts > .canopy-input {
  flex: 1 1 12em;
  width: auto;
}

.canopy-phone-extension {
  display: flex;
  align-items: center;
  gap: 8px;
}

.canopy-root .canopy-phone-extension .canopy-input {
  width: 6em;
}

.canopy-phone-extension-label {
  font-size: calc(var(--canopy-font-size, 16px) - 1px);
  font-weight: 500;
  color: var(--canopy-text, #18181b);
}

/* Month, Day, and Year, each box as wide as its digits. */
.canopy-dob-parts {
  display: flex;
  gap: 12px;
}

.canopy-dob-part {
  display: grid;
  gap: 4px;
  width: 4.5em;
}

.canopy-dob-part-year {
  width: 6em;
}

.canopy-dob-part-label {
  font-size: calc(var(--canopy-font-size, 16px) - 1px);
  font-weight: 500;
  color: var(--canopy-text, #18181b);
}

.canopy-root .canopy-submit {
  display: block;
  width: var(--canopy-button-width, 100%);
  box-sizing: border-box;
  border: none;
  border-radius: var(--canopy-radius, 8px);
  padding: 10px 16px;
  /* Buttons don't inherit the page's font on their own. */
  font-family: var(--canopy-font, inherit);
  font-size: var(--canopy-font-size, 16px);
  font-weight: 600;
  background: var(--canopy-primary, #005F6A);
  color: var(--canopy-button-text, #ffffff);
  cursor: pointer;
  min-height: 40px;
}

.canopy-root .canopy-submit[disabled] {
  opacity: 0.6;
  cursor: not-allowed;
}

.canopy-status {
  font-size: var(--canopy-font-size, 16px);
}

.canopy-status.canopy-status-error {
  color: #FF6B5A;
}

.canopy-inactive {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 8px;
  padding: 32px 16px;
  color: var(--canopy-text, #18181b);
}

.canopy-inactive-heading {
  margin: 0;
  font-family: var(--canopy-title-font, var(--canopy-font, inherit));
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--canopy-title-color, var(--canopy-text, #18181b));
}

.canopy-inactive-body {
  margin: 0;
  max-width: 360px;
  color: var(--canopy-muted-text, #71717a);
  font-size: var(--canopy-font-size, 16px);
  line-height: 1.5;
}

.canopy-success {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 16px;
  padding: 32px 24px;
  border-radius: var(--canopy-radius, 8px);
  animation: canopy-success-in 300ms ease-out;
}

@keyframes canopy-success-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.canopy-success-icon {
  width: 56px;
  height: 56px;
  border-radius: 9999px;
  background: var(--canopy-primary, #005F6A);
  color: var(--canopy-button-text, #ffffff);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.canopy-success-icon svg {
  width: 28px;
  height: 28px;
}

.canopy-success-message {
  font-family: var(--canopy-font, inherit);
  font-size: var(--canopy-font-size, 16px);
  color: var(--canopy-text, #18181b);
  line-height: 1.5;
  margin: 0;
  max-width: 420px;
  white-space: pre-wrap;
}

.canopy-success-reset {
  background: none;
  border: none;
  color: var(--canopy-primary, #005F6A);
  font-family: var(--canopy-font, inherit);
  font-size: calc(var(--canopy-font-size, 16px) - 1px);
  font-weight: 500;
  cursor: pointer;
  padding: 6px 10px;
  border-radius: var(--canopy-radius, 8px);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.canopy-success-reset:hover {
  opacity: 0.75;
}

.canopy-success-reset:focus-visible {
  outline: 2px solid var(--canopy-primary, #005F6A);
  outline-offset: 2px;
}

.canopy-header {
  margin-bottom: 16px;
}

/* Skeleton empty state */
@keyframes canopy-shimmer {
  0% { opacity: 0.4; }
  50% { opacity: 0.7; }
  100% { opacity: 0.4; }
}

.canopy-skeleton {
  display: grid;
  gap: 16px;
  pointer-events: none;
  user-select: none;
}

.canopy-skeleton-bar {
  border-radius: var(--canopy-radius, 8px);
  background: var(--canopy-border, #e4e4e7);
  animation: canopy-shimmer 2s ease-in-out infinite;
}

.canopy-skeleton-title {
  height: 1.4em;
  width: 55%;
  border-radius: 4px;
}

.canopy-skeleton-desc {
  height: 0.85em;
  width: 80%;
  border-radius: 4px;
  margin-top: -8px;
}

.canopy-skeleton-field {
  display: grid;
  gap: 6px;
}

.canopy-skeleton-label {
  height: 0.85em;
  border-radius: 4px;
}

.canopy-skeleton-input {
  height: 40px;
  border: 1px solid var(--canopy-border, #e4e4e7);
  background: var(--canopy-field-bg, #ffffff);
}

.canopy-skeleton-textarea {
  height: 80px;
  border: 1px solid var(--canopy-border, #e4e4e7);
  background: var(--canopy-field-bg, #ffffff);
}

.canopy-skeleton-button {
  height: 40px;
  width: var(--canopy-button-width, 100%);
  background: var(--canopy-primary, #005F6A);
  opacity: 0.25;
}

.canopy-title {
  font-family: var(--canopy-title-font, var(--canopy-font, inherit));
  font-size: var(--canopy-title-size, 28px);
  font-weight: var(--canopy-title-weight, 400);
  color: var(--canopy-title-color, var(--canopy-text, #18181b));
  text-align: var(--canopy-title-align, left);
  margin: 0 0 4px 0;
  line-height: 1.3;
}

.canopy-description {
  font-size: var(--canopy-font-size, 16px);
  color: var(--canopy-text, #18181b);
  margin: 0;
  line-height: 1.5;
}
`;var Ae="canopy-embed-styles";function We(){if(document.getElementById(Ae))return;let n=document.createElement("style");n.id=Ae,n.textContent=ve,document.head.appendChild(n)}function Ge(n){var e;return n.dataset.baseUrl||((e=document.querySelector("script[data-base-url]"))==null?void 0:e.getAttribute("data-base-url"))||""}function Xe(n){let e=n.dataset.theme;if(e)try{return JSON.parse(e)}catch(r){console.warn("Canopy Forms: invalid data-theme JSON");return}}function Q(){We(),Array.from(document.querySelectorAll("[data-canopy-form]")).forEach(e=>{if(e.dataset.canopyInitialized==="true"){console.warn("Canopy Forms: container already initialized");return}let r=e.dataset.canopyForm;if(!r){console.error("Canopy Forms: missing data-canopy-form attribute");return}e.dataset.canopyInitialized="true";let t=Xe(e),o=Ge(e);new k(e,{formId:r,themeOverrides:t,baseUrl:o}).init()})}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",Q):Q();window.CanopyForms={init:Q,CanopyForm:k};})();
