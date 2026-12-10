const prohibited = /\b(?:firearms?|guns?|pistols?|rifles?|shotguns?|ammunition|bullets?|explosives?|grenades?|bombs?|weapons?|crossbows?|machetes?|switchblades?|tasers?|poisons?|pesticides?|bleach|cyanide|rat poison|heroin|cocaine|methamphetamine|fentanyl|vapes?|cigarettes?|tobacco|vodka|whisky|whiskey|unlabelled drugs)\b/i

export function prohibitedListing({ name, brand, description, notes }) {
  const clean = `${name} ${brand ?? ''} ${description ?? ''} ${notes ?? ''}`.normalize('NFKC').replace(/[\p{Cf}\p{M}]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ')
  return prohibited.test(clean)
}
