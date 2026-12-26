/** The public demo, shared by its pages, the chat window and the test console. */

/** SOFIA's answers a prospect gets in her own copy: enough for two or three full conversations. */
export const DEMO_TRIAL_REPLIES = 20;
/** Per day for a clinic prepared before a sales call: the founder's rehearsal and the manager's try. */
export const DEMO_CLINIC_DAILY_REPLIES = 40;
/** From this many answers left, the counter changes colour. */
export const DEMO_TRIAL_LOW = 5;
/** Where a prospect goes once her trial is over: the booking page already linked from botflow-ia.fr. */
export const DEMO_CONTACT_URL = "https://calendly.com/yass_automat-ia/new-meeting";

/** What is left of a prospect's free answers. */
export interface DemoTrial {
  limit: number;
  remaining: number;
}
