/** The one line an establishment adds to its website, and the message that explains it to whoever looks after that site. */

export function widgetSnippet(origin: string, publicId: string) {
  return `<script src="${origin}/widget.js" data-sofia="${publicId}" async></script>`;
}

export function installationMessage({ snippet, site }: { snippet: string; site: string | null }) {
  return {
    subject: "Ajouter SOFIA à notre site",
    body: [
      "Bonjour,",
      `Pouvez-vous ajouter SOFIA, notre assistante en ligne, à notre site${site ? ` ${site}` : ""} ?`,
      "Il suffit de coller cette ligne sur toutes les pages, juste avant la balise </body> :",
      snippet,
      "Une bulle de discussion apparaîtra en bas de l'écran. Il n'y a rien d'autre à installer.",
      "Merci !",
    ].join("\n\n"),
  };
}
