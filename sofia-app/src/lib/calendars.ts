import type { CalendarErrorCode } from "@/server/calendars/errors";

/**
 * The agendas an establishment may already use, how to find the link SOFIA
 * reads, and what to say when it cannot be read. Shared by the page and the
 * server; no secret here.
 */

export const CALENDAR_SOFTWARE = ["google", "outlook", "apple", "fresha", "treatwell", "planity", "other"] as const;
export type CalendarSoftware = (typeof CALENDAR_SOFTWARE)[number];

export interface CalendarGuide {
  name: string;
  /** Whether this software is known to give a link others can read. */
  link: "yes" | "ask";
  /** Where the link is, one gesture per line. */
  steps: string[];
  note?: string;
  /** The other direction: how the platform's appointments get there. */
  back?: string;
}

export const CALENDAR_GUIDES: Record<CalendarSoftware, CalendarGuide> = {
  google: {
    name: "Google Agenda",
    link: "yes",
    steps: [
      "Sur un ordinateur, ouvrez Google Agenda (calendar.google.com). L'application du téléphone ne montre pas ce lien.",
      "En haut à droite, cliquez sur la roue dentée, puis sur « Paramètres ».",
      "Dans la colonne de gauche, descendez jusqu'à « Paramètres de mes agendas ». Cliquez sur le nom de votre agenda : c'est souvent votre propre nom.",
      "Un menu s'ouvre sous ce nom. Cliquez sur « Intégrer l'agenda ».",
      "Trouvez « Adresse secrète au format iCal ». Ne prenez pas l'« Adresse publique », placée juste avant : elle ne marche pas.",
      "L'adresse est cachée par des points. Cliquez sur l'œil à côté, puis sur « OK » quand Google vous avertit.",
      "Cliquez sur les deux feuilles, à côté de l'œil, pour copier l'adresse.",
    ],
    note: "SOFIA ne tient pas compte de ce qui est noté « Disponible » dans Google, comme le sont souvent les journées entières. Pour bloquer l'heure ou la journée, choisissez « Occupé ».",
    back: "Choisissez qui reçoit les invitations, plus bas sur cette page : chaque rendez-vous de SOFIA arrive alors dans cet agenda.",
  },
  outlook: {
    name: "Outlook",
    link: "yes",
    steps: [
      "Sur un ordinateur, ouvrez Outlook dans votre navigateur (outlook.com), puis le calendrier.",
      "Cliquez sur la roue dentée, puis « Calendrier » et « Calendriers partagés ».",
      "Sous « Publier un calendrier », choisissez votre calendrier et ce que les autres peuvent voir : les heures occupées suffisent. Cliquez sur « Publier ».",
      "Copiez le lien ICS (pas le lien HTML).",
    ],
    back: "Choisissez qui reçoit les invitations, plus bas sur cette page : chaque rendez-vous de SOFIA arrive alors dans cet agenda.",
  },
  apple: {
    name: "Calendrier Apple",
    link: "yes",
    steps: [
      "Sur votre iPhone, ouvrez l'application Calendrier et touchez « Calendriers », en bas.",
      "Touchez le « i » à côté du calendrier iCloud où vous notez vos rendez-vous.",
      "Activez « Calendrier public », touchez « Envoyer le lien », puis « Copier ».",
    ],
    note: "Avec Apple, toute personne qui a ce lien voit aussi le titre des rendez-vous : ne le donnez qu'à SOFIA, qui ne garde que les heures.",
    back: "Choisissez qui reçoit les invitations, plus bas sur cette page : chaque rendez-vous de SOFIA arrive alors dans cet agenda.",
  },
  fresha: {
    name: "Fresha",
    link: "yes",
    steps: [
      "Dans Fresha, cliquez sur votre photo, puis « Mon profil » et « Espaces de travail ». Cliquez sur « Gérer ».",
      "Sous « Agendas liés », cliquez sur « Lier un agenda », puis choisissez « Autres agendas ».",
      "Choisissez d'exporter les rendez-vous, avec les temps bloqués, puis terminez.",
      "Copiez l'adresse que Fresha vous donne.",
    ],
    back: "Dans Fresha, liez une deuxième fois « Autres agendas », en choisissant cette fois d'importer. Collez-y le lien de SOFIA, plus bas sur cette page : ses rendez-vous y bloqueront l'heure.",
    note: "Fresha peut mettre jusqu'à 15 minutes à transmettre un nouveau rendez-vous. Si votre agenda se remplit très vite, « Votre équipe confirme » reste plus sûr.",
  },
  treatwell: {
    name: "Treatwell",
    link: "ask",
    steps: [
      "Demandez à Treatwell si votre compte peut donner un « lien iCal » de votre agenda, puis collez-le ici.",
    ],
    back: "Treatwell sait lire un lien. Donnez-lui celui de SOFIA, plus bas sur cette page : ses rendez-vous y bloqueront l'heure.",
    note: "Sans ce lien, SOFIA ne voit pas les rendez-vous pris sur Treatwell : laissez votre équipe confirmer.",
  },
  planity: {
    name: "Planity",
    link: "ask",
    steps: [
      "Demandez à votre conseiller Planity : « Pouvez-vous me donner un lien iCal de mon agenda ? ». Planity n'en annonce pas publiquement.",
      "S'il vous en donne un, collez-le ici : SOFIA verra vos heures prises.",
    ],
    note: "Sans ce lien, SOFIA ne voit pas votre agenda Planity : laissez votre équipe confirmer. SOFIA vous transmet la demande complète, et vous l'inscrivez dans Planity.",
  },
  other: {
    name: "Un autre agenda",
    link: "yes",
    steps: [
      "Dans les réglages de votre agenda, cherchez « Exporter », « Partager », « Synchroniser » ou « iCal ».",
      "Copiez le lien proposé. Il commence par https:// ou webcal://, et finit souvent par .ics.",
      "Vous ne trouvez pas ? Demandez au support de votre logiciel « le lien iCal de mon agenda ».",
    ],
  },
};

export const isCalendarSoftware = (value: unknown): value is CalendarSoftware => typeof value === "string" && (CALENDAR_SOFTWARE as readonly string[]).includes(value);

/** What went wrong, and what to do about it. */
export const CALENDAR_ERROR_MESSAGES: Record<CalendarErrorCode, string> = {
  address: "Ce n'est pas un lien d'agenda. Il commence par https:// ou webcal://.",
  not_found: "Ce lien n'existe pas ou n'existe plus. Copiez-le de nouveau depuis votre agenda.",
  denied: "Votre agenda refuse la lecture. Prenez l'adresse secrète (ou le lien public), pas l'adresse de la page.",
  unreachable: "Votre agenda ne répond pas en ce moment. Réessayez dans quelques minutes.",
  not_calendar: "Ce lien ouvre une page, pas un agenda. Cherchez celui marqué « iCal » ou « ICS ».",
  too_large: "Cet agenda contient trop de rendez-vous pour être lu. Reliez plutôt un agenda par praticienne.",
  unsupported: "SOFIA ne comprend pas tout le contenu de cet agenda. Par prudence, elle ne s'en sert pas.",
};

export const calendarErrorMessage = (code: string | null) => (code && code in CALENDAR_ERROR_MESSAGES ? CALENDAR_ERROR_MESSAGES[code as CalendarErrorCode] : CALENDAR_ERROR_MESSAGES.unreachable);

/** Google shows two almost identical addresses, and the public one only answers when the whole agenda is public. */
const GOOGLE_PUBLIC_ADDRESS = /\/\/calendar\.google\.com\/calendar\/ical\/[^/]+\/public\//i;

/** The same, for a link someone has just pasted. */
export const linkErrorMessage = (code: CalendarErrorCode, address: string) =>
  (code === "not_found" || code === "denied") && GOOGLE_PUBLIC_ADDRESS.test(address)
    ? "C'est l'adresse publique de Google, et votre agenda est privé. Copiez plutôt l'« Adresse secrète au format iCal », juste en dessous."
    : calendarErrorMessage(code);

export interface BusyBlock {
  /** Minutes since local midnight. */
  startMinute: number;
  endMinute: number;
  labels: string[];
}

/** Busy times of one day, those that overlap drawn as one block. */
export function mergeBusyBlocks(blocks: BusyBlock[]): BusyBlock[] {
  const merged: BusyBlock[] = [];
  for (const block of [...blocks].sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute)) {
    const last = merged.at(-1);
    if (last && block.startMinute < last.endMinute) {
      last.endMinute = Math.max(last.endMinute, block.endMinute);
      last.labels = [...new Set([...last.labels, ...block.labels])];
    } else {
      merged.push({ ...block, labels: [...block.labels] });
    }
  }
  return merged;
}
