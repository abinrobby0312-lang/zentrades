export type Stage = "Cold" | "Warm" | "Hot" | "AE bucket" | "Disqualified";
export type Trade = "Fire & life safety" | "HVAC" | "Electrical" | "Plumbing";
export type SizeBand = "1" | "2-5" | "5-10" | "10-50" | "50+";
export type Channel = "Call" | "Email" | "LinkedIn";

export const STAGES: Stage[] = ["Cold", "Warm", "Hot", "AE bucket", "Disqualified"];

export interface Bant { budget: boolean; authority: boolean; need: boolean; timeline: boolean }

export interface Company {
  id: string;
  name: string;
  domain: string;
  trade: Trade;
  size: SizeBand;
  techs: number;
  segment: "Residential" | "Light commercial" | "Mixed";
  accounting: "QuickBooks Online" | "QuickBooks Desktop" | "Manual (paper/Excel)";
  currentSoftware: string;
  city: string;
  state: string;
  tz: string;
  stage: Stage;
  bant: Bant;
  source: string;
  lastTouch: string;
  nextStep: string;
  industrial?: boolean;
}

export interface Contact {
  id: string;
  companyId: string;
  name: string;
  title: string;
  phone: string;
  email: string;
  decisionMaker: boolean;
}

export interface Task {
  id: string;
  companyId: string;
  contactId: string;
  channel: Channel;
  title: string;
  due: "Overdue" | "Today" | "Tomorrow";
  sequence?: string;
  step?: string;
}

export interface Activity {
  id: string;
  companyId: string;
  type: "Call" | "Email" | "Note" | "LinkedIn" | "Stage";
  when: string;
  summary: string;
}

export interface Sequence {
  id: string;
  name: string;
  audience: string;
  steps: { day: number; channel: Channel; title: string }[];
  enrolled: number;
  replyRate: number;
  meetings: number;
}

const b = (budget: boolean, authority: boolean, need: boolean, timeline: boolean): Bant => ({ budget, authority, need, timeline });

export const companies: Company[] = [
  { id: "c1", name: "Redline Fire Protection", domain: "redlinefire.example", trade: "Fire & life safety", size: "10-50", techs: 22, segment: "Light commercial", accounting: "QuickBooks Online", currentSoftware: "Uptick", city: "Dallas", state: "TX", tz: "America/Chicago", stage: "Hot", bant: b(true, true, true, false), source: "Website demo request", lastTouch: "2 days ago", nextStep: "Confirm timeline, then book AE demo" },
  { id: "c2", name: "Keystone Sprinkler Co.", domain: "keystonesprinkler.example", trade: "Fire & life safety", size: "5-10", techs: 8, segment: "Light commercial", accounting: "QuickBooks Desktop", currentSoftware: "Paper + Excel", city: "Philadelphia", state: "PA", tz: "America/New_York", stage: "Warm", bant: b(false, true, true, false), source: "Outbound list", lastTouch: "Yesterday", nextStep: "Discovery call on NFPA 25 inspections" },
  { id: "c3", name: "Summit Air Mechanical", domain: "summitair.example", trade: "HVAC", size: "10-50", techs: 31, segment: "Mixed", accounting: "QuickBooks Online", currentSoftware: "ServiceTitan", city: "Denver", state: "CO", tz: "America/Denver", stage: "Warm", bant: b(true, false, true, false), source: "Trade show", lastTouch: "4 days ago", nextStep: "Reach the GM, not the dispatcher" },
  { id: "c4", name: "Brightline Electric", domain: "brightlineelectric.example", trade: "Electrical", size: "2-5", techs: 4, segment: "Residential", accounting: "Manual (paper/Excel)", currentSoftware: "None", city: "Tampa", state: "FL", tz: "America/New_York", stage: "Cold", bant: b(false, false, false, false), source: "Outbound list", lastTouch: "Never", nextStep: "First touch: owner call" },
  { id: "c5", name: "Pacific Flow Plumbing", domain: "pacificflow.example", trade: "Plumbing", size: "5-10", techs: 9, segment: "Mixed", accounting: "QuickBooks Online", currentSoftware: "Housecall Pro", city: "San Diego", state: "CA", tz: "America/Los_Angeles", stage: "Cold", bant: b(false, false, false, false), source: "Clay enrichment", lastTouch: "Never", nextStep: "First touch: email on backflow testing" },
  { id: "c6", name: "Guardian Alarm & Detection", domain: "guardianalarm.example", trade: "Fire & life safety", size: "50+", techs: 64, segment: "Light commercial", accounting: "QuickBooks Desktop", currentSoftware: "Inspect Point", city: "Chicago", state: "IL", tz: "America/Chicago", stage: "AE bucket", bant: b(true, true, true, true), source: "Referral", lastTouch: "Today", nextStep: "AE demo booked Thu 10:00 CT" },
  { id: "c7", name: "Northstar Heating & Cooling", domain: "northstarhvac.example", trade: "HVAC", size: "2-5", techs: 3, segment: "Residential", accounting: "QuickBooks Online", currentSoftware: "Jobber", city: "Minneapolis", state: "MN", tz: "America/Chicago", stage: "Warm", bant: b(true, true, false, false), source: "LinkedIn", lastTouch: "3 days ago", nextStep: "Send maintenance-contract case study" },
  { id: "c8", name: "Volt Pro Services", domain: "voltpro.example", trade: "Electrical", size: "10-50", techs: 18, segment: "Light commercial", accounting: "QuickBooks Online", currentSoftware: "FieldEdge", city: "Phoenix", state: "AZ", tz: "America/Phoenix", stage: "Cold", bant: b(false, false, false, false), source: "Outbound list", lastTouch: "Never", nextStep: "Call the service manager" },
  { id: "c9", name: "Harbor Fire & Safety", domain: "harborfire.example", trade: "Fire & life safety", size: "1", techs: 1, segment: "Light commercial", accounting: "Manual (paper/Excel)", currentSoftware: "Paper", city: "San Juan", state: "PR", tz: "America/Puerto_Rico", stage: "Warm", bant: b(false, true, true, true), source: "Website", lastTouch: "Yesterday", nextStep: "Pricing question: loop in budget" },
  { id: "c10", name: "Ironclad Industrial Electric", domain: "ironclad.example", trade: "Electrical", size: "50+", techs: 120, segment: "Light commercial", accounting: "QuickBooks Desktop", currentSoftware: "Procore", city: "Houston", state: "TX", tz: "America/Chicago", stage: "Disqualified", bant: b(true, true, false, false), source: "Outbound list", lastTouch: "1 week ago", nextStep: "Out of ICP: refinery and plant work", industrial: true },
];

export const contacts: Contact[] = [
  { id: "p1", companyId: "c1", name: "Marcus Hale", title: "Owner", phone: "(214) 555-0142", email: "marcus@redlinefire.example", decisionMaker: true },
  { id: "p2", companyId: "c1", name: "Dana Ruiz", title: "Office Manager", phone: "(214) 555-0177", email: "dana@redlinefire.example", decisionMaker: false },
  { id: "p3", companyId: "c2", name: "Tom Kowalski", title: "Owner", phone: "(215) 555-0110", email: "tom@keystonesprinkler.example", decisionMaker: true },
  { id: "p4", companyId: "c3", name: "Priya Shah", title: "General Manager", phone: "(303) 555-0198", email: "priya@summitair.example", decisionMaker: true },
  { id: "p5", companyId: "c3", name: "Jake Morrow", title: "Dispatcher", phone: "(303) 555-0131", email: "jake@summitair.example", decisionMaker: false },
  { id: "p6", companyId: "c4", name: "Luis Ortega", title: "Owner / Master Electrician", phone: "(813) 555-0164", email: "luis@brightlineelectric.example", decisionMaker: true },
  { id: "p7", companyId: "c5", name: "Karen Liu", title: "Service Manager", phone: "(619) 555-0185", email: "karen@pacificflow.example", decisionMaker: true },
  { id: "p8", companyId: "c6", name: "Robert Klein", title: "VP Operations", phone: "(312) 555-0120", email: "rklein@guardianalarm.example", decisionMaker: true },
  { id: "p9", companyId: "c7", name: "Erik Lund", title: "Owner", phone: "(612) 555-0153", email: "erik@northstarhvac.example", decisionMaker: true },
  { id: "p10", companyId: "c8", name: "Angela Brooks", title: "Service Manager", phone: "(602) 555-0109", email: "angela@voltpro.example", decisionMaker: true },
  { id: "p11", companyId: "c9", name: "Carlos Rivera", title: "Owner", phone: "(787) 555-0136", email: "carlos@harborfire.example", decisionMaker: true },
  { id: "p12", companyId: "c10", name: "Glen Foster", title: "Project Director", phone: "(713) 555-0171", email: "gfoster@ironclad.example", decisionMaker: false },
];

export const tasks: Task[] = [
  { id: "t1", companyId: "c1", contactId: "p1", channel: "Call", title: "Confirm timeline before AE handoff", due: "Overdue", sequence: "Fire: switch from Uptick", step: "Step 4 of 6" },
  { id: "t2", companyId: "c2", contactId: "p3", channel: "Call", title: "Discovery: how are NFPA 25 inspections tracked?", due: "Today", sequence: "Fire: paper to digital", step: "Step 2 of 6" },
  { id: "t3", companyId: "c4", contactId: "p6", channel: "Call", title: "First touch: intro call to owner", due: "Today", sequence: "Small shop: no software", step: "Step 1 of 5" },
  { id: "t4", companyId: "c9", contactId: "p11", channel: "Email", title: "Reply to pricing question", due: "Overdue" },
  { id: "t5", companyId: "c3", contactId: "p4", channel: "LinkedIn", title: "Connect with GM and reference ServiceTitan cost", due: "Today", sequence: "Mid-size: ServiceTitan alternative", step: "Step 3 of 6" },
  { id: "t6", companyId: "c5", contactId: "p7", channel: "Email", title: "Intro email: backflow testing reminders", due: "Today", sequence: "Plumbing: recurring work", step: "Step 1 of 5" },
  { id: "t7", companyId: "c7", contactId: "p9", channel: "Email", title: "Send maintenance-contract case study", due: "Today", sequence: "Small shop: outgrowing Jobber", step: "Step 3 of 5" },
  { id: "t8", companyId: "c8", contactId: "p10", channel: "Call", title: "First touch: service manager", due: "Today", sequence: "Mid-size: generalist switch", step: "Step 1 of 6" },
  { id: "t9", companyId: "c6", contactId: "p8", channel: "Email", title: "Send AE demo confirmation and agenda", due: "Tomorrow" },
];

export const activities: Activity[] = [
  { id: "a1", companyId: "c1", type: "Call", when: "Dec 1, 8:40 PM IST", summary: "Connected with Marcus. 22 techs, Uptick for inspections, separate tool for service jobs. Pain: deficiencies not turning into quotes. Budget approved for Q1." },
  { id: "a2", companyId: "c1", type: "Email", when: "Nov 28", summary: "Sent NFPA 72 and 25 forms overview with deficiency-to-quote video." },
  { id: "a3", companyId: "c1", type: "Stage", when: "Nov 28", summary: "Stage changed Warm → Hot (demo request on website)." },
  { id: "a4", companyId: "c1", type: "Note", when: "Nov 20", summary: "Website demo request. Mentioned annual inspections for 400+ restaurant hoods." },
  { id: "a5", companyId: "c2", type: "Call", when: "Dec 2, 9:15 PM IST", summary: "Tom picked up, busy on site. Asked for a call back Thursday. Uses paper reports, 8 techs." },
  { id: "a6", companyId: "c6", type: "Stage", when: "Today", summary: "BANT complete. Moved to AE bucket, demo booked Thu 10:00 CT." },
  { id: "a7", companyId: "c3", type: "Email", when: "Nov 29", summary: "Dispatcher replied: 'GM handles software decisions.'" },
];

export const sequences: Sequence[] = [
  { id: "s1", name: "Fire: switch from Uptick", audience: "Fire contractors on Uptick or Inspect Point", enrolled: 34, replyRate: 18, meetings: 5, steps: [
    { day: 1, channel: "Email", title: "Inspections and service jobs in one system" },
    { day: 2, channel: "Call", title: "Owner call: deficiency-to-quote angle" },
    { day: 4, channel: "LinkedIn", title: "Connect + NFPA forms clip" },
    { day: 6, channel: "Call", title: "Follow-up call" },
    { day: 9, channel: "Email", title: "Case study: hood inspection contractor" },
    { day: 14, channel: "Email", title: "Break-up email" },
  ] },
  { id: "s2", name: "Fire: paper to digital", audience: "Fire shops on paper or Excel", enrolled: 51, replyRate: 12, meetings: 4, steps: [
    { day: 1, channel: "Call", title: "Owner call: how are inspections tracked?" },
    { day: 2, channel: "Email", title: "Lost reports cost: 1-pager" },
    { day: 5, channel: "Call", title: "Follow-up call" },
    { day: 7, channel: "LinkedIn", title: "Connect" },
    { day: 10, channel: "Email", title: "NFPA 25 form walkthrough" },
    { day: 15, channel: "Email", title: "Break-up email" },
  ] },
  { id: "s3", name: "Small shop: outgrowing Jobber", audience: "2-10 tech HVAC/plumbing on Jobber or Housecall Pro", enrolled: 62, replyRate: 9, meetings: 3, steps: [
    { day: 1, channel: "Email", title: "Maintenance contracts on autopilot" },
    { day: 3, channel: "Call", title: "Owner call" },
    { day: 6, channel: "Email", title: "Case study" },
    { day: 9, channel: "Call", title: "Follow-up call" },
    { day: 14, channel: "Email", title: "Break-up email" },
  ] },
  { id: "s4", name: "Mid-size: ServiceTitan alternative", audience: "10-50 tech shops on ServiceTitan", enrolled: 27, replyRate: 14, meetings: 2, steps: [
    { day: 1, channel: "Email", title: "Same power, less cost" },
    { day: 2, channel: "Call", title: "GM call" },
    { day: 4, channel: "LinkedIn", title: "Connect with GM" },
    { day: 7, channel: "Call", title: "Follow-up call" },
    { day: 10, channel: "Email", title: "ROI breakdown" },
    { day: 15, channel: "Email", title: "Break-up email" },
  ] },
];

export const talkTracks: Record<string, string> = {
  Uptick: "Uptick covers fire inspections only. ZenTrades runs inspections and service jobs in one system, with NFPA 10/13/25/72/96 forms and deficiency-to-quote in one click.",
  "Inspect Point": "Inspect Point is fire-only. Ask how they handle service calls and invoicing today; ZenTrades keeps NFPA inspections, quotes, scheduling and QuickBooks sync together.",
  ServiceTitan: "ServiceTitan targets larger shops and is costly to run. Lead with comparable scheduling, dispatch and reporting, plus compliance depth for any fire or backflow work.",
  Jobber: "Jobber is a home-service generalist. Growing shops outgrow it on recurring maintenance contracts, price books and multi-tech scheduling.",
  "Housecall Pro": "Housecall Pro is a generalist. Ask about recurring work (backflow testing, maintenance agreements) and light commercial jobs where it gets thin.",
  FieldEdge: "FieldEdge is a generalist. Probe light commercial work, recurring inspections and how estimates become invoices.",
  None: "No FSM yet. Lead with the seven leaks: double bookings, lost paperwork, idle techs, drive time, no live view, unquoted repairs, slow invoicing.",
  Paper: "Paper shop. Ask how many reports go missing between field and office and how long invoicing takes after a job.",
  "Paper + Excel": "Paper and Excel. Ask how inspections due dates are tracked and how deficiencies become quotes today.",
};

export function decisionMakerHint(size: SizeBand): string {
  if (size === "1" || size === "2-5") return "Ask for the owner";
  if (size === "5-10") return "Owner decides, service manager has input";
  return "GM or department heads; owner signs big spend";
}

export function localTime(tz: string, now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true });
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hour12: false }).format(now));
  return { label: fmt.format(now), inHours: hour >= 8 && hour < 17 };
}

export const companyById = (id: string) => companies.find((c) => c.id === id)!;
export const contactById = (id: string) => contacts.find((c) => c.id === id)!;
export const bantCount = (x: Bant) => [x.budget, x.authority, x.need, x.timeline].filter(Boolean).length;
