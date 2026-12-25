import "server-only";

import type { OutreachType } from "@/lib/automations";
import { customerLayout, escapeHtml, type RenderedEmail } from "@/server/email/templates";

/*
 * Emails written to the establishment's clients, in their language and in its
 * name. No care is ever named in a subject line: a lock screen is read by
 * others.
 */

export const MESSAGE_LANGUAGES = ["fr", "pt", "en"] as const;
export type MessageLanguage = (typeof MESSAGE_LANGUAGES)[number];

export function messageLanguage(...candidates: Array<string | null | undefined>): MessageLanguage {
  for (const candidate of candidates) {
    const base = candidate?.slice(0, 2).toLowerCase();
    if ((MESSAGE_LANGUAGES as readonly string[]).includes(base ?? "")) return base as MessageLanguage;
  }
  return "fr";
}

const LOCALES: Record<MessageLanguage, string> = { fr: "fr-FR", pt: "pt-PT", en: "en-GB" };

export interface Establishment {
  name: string;
  timezone: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  websiteUrl: string | null;
  cancellationPolicy: string | null;
}

export type AppointmentNews = "booked" | "moved" | "cancelled";

export type CustomerMessage =
  | { type: "APPOINTMENT_CONFIRMATION"; news: AppointmentNews; startsAt: Date; service: string | null; practitioner: string | null }
  | { type: "APPOINTMENT_REMINDER"; startsAt: Date; service: string | null; practitioner: string | null }
  | { type: "NO_SHOW_RECOVERY"; step: number; startsAt: Date }
  | { type: "LEAD_RECOVERY"; step: number; service: string | null }
  | { type: "REACTIVATION"; subject: string; body: string };

/** The message before its layout: what the settings page previews and what the email renders. */
export interface MessageContent {
  subject: string;
  heading: string;
  paragraphs: string[];
  details: Array<{ label: string; value: string }>;
}

interface Copy {
  hello: (name: string | null) => string;
  labels: { when: string; service: string; practitioner: string; where: string };
  news: Record<AppointmentNews, { subject: (org: string) => string; heading: string; text: (org: string) => string }>;
  reminder: { subject: (org: string, when: string) => string; heading: string; text: (org: string) => string };
  noShow: Array<{ subject: (org: string) => string; heading: string; text: (org: string, when: string) => string[] }>;
  lead: Array<{ subject: (org: string) => string; heading: string; text: (org: string, service: string | null) => string[] }>;
  contact: (channels: { phone: string | null; email: string | null }) => string | null;
  change: string;
  policy: string;
  book: string;
  sentBy: (org: string) => string;
  unsubscribe: string;
}

const join = (parts: Array<string | null>, or: string) => parts.filter(Boolean).join(or);

const COPY: Record<MessageLanguage, Copy> = {
  fr: {
    hello: (name) => (name ? `Bonjour ${name},` : "Bonjour,"),
    labels: { when: "Date", service: "Prestation", practitioner: "Avec", where: "Adresse" },
    news: {
      booked: { subject: (org) => `Votre rendez-vous chez ${org} est confirmé`, heading: "Votre rendez-vous est confirmé", text: (org) => `Nous avons hâte de vous accueillir chez ${org}. Voici le récapitulatif.` },
      moved: { subject: (org) => `Votre rendez-vous chez ${org} a changé d'horaire`, heading: "Votre rendez-vous a été déplacé", text: () => "Voici le nouvel horaire. Il remplace le précédent." },
      cancelled: { subject: (org) => `Votre rendez-vous chez ${org} est annulé`, heading: "Votre rendez-vous est annulé", text: () => "Le rendez-vous ci-dessous n'aura pas lieu. Si vous souhaitez un autre créneau, contactez-nous." },
    },
    reminder: { subject: (org, when) => `Rappel : ${when} chez ${org}`, heading: "Nous vous attendons", text: (org) => `Petit rappel de votre rendez-vous chez ${org}.` },
    noShow: [
      { subject: (org) => `Nous vous attendions chez ${org}`, heading: "Nous vous attendions", text: (org, when) => [`Vous aviez rendez-vous chez ${org} le ${when} et vous n'avez pas pu venir. Rien de grave, un imprévu arrive à tout le monde.`, "Voulez-vous que nous trouvions un autre moment ?"] },
      { subject: (org) => `Un autre créneau chez ${org} ?`, heading: "On vous garde une place ?", text: () => ["Votre rendez-vous manqué peut être reprogrammé quand vous le souhaitez. Dites-nous simplement quel jour vous arrange."] },
    ],
    lead: [
      { subject: (org) => `Votre demande chez ${org}`, heading: "Votre demande est-elle toujours d'actualité ?", text: (org, service) => [`Vous nous avez écrit${service ? ` au sujet de : ${service}` : ""}, et nous ne voudrions pas laisser votre demande sans suite.`, "Avez-vous une question, ou souhaitez-vous que nous vous proposions un créneau ?"] },
      { subject: (org) => `Une question avant de venir chez ${org} ?`, heading: "Une question avant de vous décider ?", text: (_org, service) => [`Choisir un soin prend parfois un peu de temps${service ? ` (${service})` : ""}. Nous sommes là pour répondre à vos questions, sans engagement.`] },
      { subject: (org) => `Dernier message de ${org}`, heading: "Nous restons à votre écoute", text: () => ["C'est notre dernier message à propos de votre demande. Si vous souhaitez venir plus tard, nous serons heureux de vous accueillir."] },
    ],
    contact: ({ phone, email }) => (phone || email ? `Pour nous joindre : ${join([phone, email], " ou ")}.` : null),
    change: "Un empêchement ? Prévenez-nous dès que possible pour déplacer ou annuler votre rendez-vous.",
    policy: "Conditions d'annulation",
    book: "Voir notre site",
    sentBy: (org) => `Ce message vous est envoyé par ${org}.`,
    unsubscribe: "Ne plus recevoir ces messages",
  },
  pt: {
    hello: (name) => (name ? `Olá ${name},` : "Olá,"),
    labels: { when: "Data", service: "Serviço", practitioner: "Com", where: "Morada" },
    news: {
      booked: { subject: (org) => `${org}: a sua marcação está confirmada`, heading: "A sua marcação está confirmada", text: (org) => `Contamos consigo na ${org}. Aqui fica o resumo.` },
      moved: { subject: (org) => `${org}: a sua marcação mudou de horário`, heading: "A sua marcação foi alterada", text: () => "Aqui está o novo horário, que substitui o anterior." },
      cancelled: { subject: (org) => `${org}: a sua marcação foi cancelada`, heading: "A sua marcação foi cancelada", text: () => "A marcação abaixo não se vai realizar. Se quiser outro horário, contacte-nos." },
    },
    reminder: { subject: (org, when) => `Lembrete da ${org}: ${when}`, heading: "Estamos à sua espera", text: (org) => `Um pequeno lembrete da sua marcação na ${org}.` },
    noShow: [
      { subject: (org) => `${org}: estávamos à sua espera`, heading: "Estávamos à sua espera", text: (org, when) => [`Tinha uma marcação na ${org} para ${when} e não pôde vir. Não faz mal, imprevistos acontecem a todos.`, "Quer que encontremos outro momento?"] },
      { subject: (org) => `${org}: quer outro horário?`, heading: "Guardamos-lhe um lugar?", text: () => ["A sua marcação pode ser remarcada quando quiser. Diga-nos apenas que dia lhe dá mais jeito."] },
    ],
    lead: [
      { subject: (org) => `O seu pedido na ${org}`, heading: "O seu pedido mantém-se?", text: (_org, service) => [`Escreveu-nos${service ? ` sobre: ${service}` : ""} e não queremos deixar o seu pedido sem seguimento.`, "Tem alguma dúvida, ou quer que lhe proponhamos um horário?"] },
      { subject: (org) => `${org}: alguma dúvida antes de marcar?`, heading: "Alguma dúvida antes de decidir?", text: (_org, service) => [`Escolher um tratamento leva por vezes algum tempo${service ? ` (${service})` : ""}. Estamos aqui para responder às suas perguntas, sem compromisso.`] },
      { subject: (org) => `Última mensagem da ${org}`, heading: "Continuamos ao seu dispor", text: () => ["Esta é a nossa última mensagem sobre o seu pedido. Se quiser vir mais tarde, cá estaremos."] },
    ],
    contact: ({ phone, email }) => (phone || email ? `Para nos contactar: ${join([phone, email], " ou ")}.` : null),
    change: "Surgiu um imprevisto? Avise-nos assim que possível para alterar ou cancelar a sua marcação.",
    policy: "Condições de cancelamento",
    book: "Ver o nosso site",
    sentBy: (org) => `Esta mensagem foi enviada por ${org}.`,
    unsubscribe: "Deixar de receber estas mensagens",
  },
  en: {
    hello: (name) => (name ? `Hello ${name},` : "Hello,"),
    labels: { when: "Date", service: "Service", practitioner: "With", where: "Address" },
    news: {
      booked: { subject: (org) => `Your appointment at ${org} is confirmed`, heading: "Your appointment is confirmed", text: (org) => `We look forward to seeing you at ${org}. Here are the details.` },
      moved: { subject: (org) => `Your appointment at ${org} has a new time`, heading: "Your appointment has been moved", text: () => "Here is the new time. It replaces the previous one." },
      cancelled: { subject: (org) => `Your appointment at ${org} is cancelled`, heading: "Your appointment is cancelled", text: () => "The appointment below will not take place. Contact us if you would like another time." },
    },
    reminder: { subject: (org, when) => `Reminder: ${when} at ${org}`, heading: "See you soon", text: (org) => `A quick reminder of your appointment at ${org}.` },
    noShow: [
      { subject: (org) => `We missed you at ${org}`, heading: "We missed you", text: (org, when) => [`You had an appointment at ${org} on ${when} and we did not see you. No harm done, these things happen.`, "Would you like us to find another time?"] },
      { subject: (org) => `Another time at ${org}?`, heading: "Shall we save you a place?", text: () => ["Your missed appointment can be rebooked whenever you like. Just tell us which day suits you."] },
    ],
    lead: [
      { subject: (org) => `Your request at ${org}`, heading: "Still interested?", text: (_org, service) => [`You wrote to us${service ? ` about: ${service}` : ""}, and we would not want to leave you without an answer.`, "Do you have a question, or would you like us to suggest a time?"] },
      { subject: (org) => `A question before visiting ${org}?`, heading: "A question before you decide?", text: (_org, service) => [`Choosing a treatment can take a little time${service ? ` (${service})` : ""}. We are here to answer your questions, with no obligation.`] },
      { subject: (org) => `A last message from ${org}`, heading: "We are here when you need us", text: () => ["This is our last message about your request. If you would like to visit later, we will be happy to welcome you."] },
    ],
    contact: ({ phone, email }) => (phone || email ? `To reach us: ${join([phone, email], " or ")}.` : null),
    change: "Something came up? Let us know as soon as possible to move or cancel your appointment.",
    policy: "Cancellation policy",
    book: "Visit our website",
    sentBy: (org) => `This message was sent to you by ${org}.`,
    unsubscribe: "Stop receiving these messages",
  },
};

function when(date: Date, language: MessageLanguage, timeZone: string, style: "full" | "short") {
  return new Intl.DateTimeFormat(LOCALES[language], {
    timeZone,
    weekday: style === "full" ? "long" : undefined,
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function composeMessage(message: CustomerMessage, input: { language: MessageLanguage; firstName: string | null; establishment: Establishment }): MessageContent {
  const { language, establishment } = input;
  const copy = COPY[language];
  const org = establishment.name;
  const hello = copy.hello(input.firstName);
  const contact = copy.contact(establishment);
  const closing = contact ? [contact] : [];

  if (message.type === "REACTIVATION") {
    const paragraphs = message.body.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
    return { subject: message.subject, heading: org, paragraphs: [...paragraphs, ...closing], details: [] };
  }
  if (message.type === "APPOINTMENT_CONFIRMATION" || message.type === "APPOINTMENT_REMINDER") {
    const details = [
      { label: copy.labels.when, value: when(message.startsAt, language, establishment.timezone, "full") },
      { label: copy.labels.service, value: message.service },
      { label: copy.labels.practitioner, value: message.practitioner },
      { label: copy.labels.where, value: message.type === "APPOINTMENT_CONFIRMATION" && message.news === "cancelled" ? null : establishment.address },
    ].filter((detail): detail is { label: string; value: string } => Boolean(detail.value));
    const cancelled = message.type === "APPOINTMENT_CONFIRMATION" && message.news === "cancelled";
    const policy = !cancelled && establishment.cancellationPolicy ? [`${copy.policy}${language === "fr" ? " " : ""}: ${establishment.cancellationPolicy}`] : [];
    const news = message.type === "APPOINTMENT_CONFIRMATION" ? copy.news[message.news] : null;
    return {
      subject: news ? news.subject(org) : copy.reminder.subject(org, when(message.startsAt, language, establishment.timezone, "short")),
      heading: news ? news.heading : copy.reminder.heading,
      paragraphs: [hello, (news ?? copy.reminder).text(org), ...(cancelled ? [] : [copy.change]), ...policy, ...closing],
      details,
    };
  }
  if (message.type === "NO_SHOW_RECOVERY") {
    const step = copy.noShow[Math.min(message.step, copy.noShow.length) - 1]!;
    return { subject: step.subject(org), heading: step.heading, paragraphs: [hello, ...step.text(org, when(message.startsAt, language, establishment.timezone, "short")), ...closing], details: [] };
  }
  const step = copy.lead[Math.min(message.step, copy.lead.length) - 1]!;
  return { subject: step.subject(org), heading: step.heading, paragraphs: [hello, ...step.text(org, message.service), ...closing], details: [] };
}

/** `unsubscribeUrl` is required on everything but messages about the client's own visit. */
export function renderMessage(content: MessageContent, input: { type: OutreachType; language: MessageLanguage; establishment: Establishment; unsubscribeUrl: string | null }): RenderedEmail {
  const copy = COPY[input.language];
  const { establishment } = input;
  const website = establishment.websiteUrl && /^https?:\/\//.test(establishment.websiteUrl) ? establishment.websiteUrl : null;
  const showWebsite = website && (input.type === "REACTIVATION" || input.type === "LEAD_RECOVERY" || input.type === "NO_SHOW_RECOVERY");
  return {
    template: input.type.toLowerCase(),
    subject: content.subject,
    html: customerLayout({
      language: input.language,
      senderName: establishment.name,
      preheader: content.paragraphs[1] ?? content.paragraphs[0] ?? content.heading,
      heading: content.heading,
      paragraphs: content.paragraphs.map((paragraph) => escapeHtml(paragraph).replace(/\n/g, "<br>")),
      details: content.details,
      action: showWebsite ? { label: copy.book, url: website } : undefined,
      sentBy: copy.sentBy(establishment.name),
      unsubscribe: input.unsubscribeUrl ? { label: copy.unsubscribe, url: input.unsubscribeUrl } : undefined,
    }),
    text: [
      content.heading,
      "",
      ...content.paragraphs.flatMap((paragraph) => [paragraph, ""]),
      ...(content.details.length ? [...content.details.map((detail) => `${detail.label} : ${detail.value}`), ""] : []),
      ...(showWebsite ? [`${copy.book} : ${website}`, ""] : []),
      copy.sentBy(establishment.name),
      ...(input.unsubscribeUrl ? [`${copy.unsubscribe} : ${input.unsubscribeUrl}`] : []),
    ].join("\n"),
  };
}
