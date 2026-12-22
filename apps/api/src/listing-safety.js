const prohibited = /\b(?:firearms?|guns?|pistols?|rifles?|shotguns?|ammunition|bullets?|explosives?|grenades?|bombs?|weapons?|crossbows?|machetes?|switchblades?|knives|tasers?|poisons?|pesticides?|bleach|cyanide|rat poison|heroin|cocaine|methamphetamine|fentanyl|narcotics?|opium|lsd|mdma|ecstasy|cannabis|marijuana|weed|vapes?|cigarettes?|tobacco|vodka|whisky|whiskey|unlabelled drugs|drugs?)\b/i

export function prohibitedListing({ name, brand, description, notes }) {
  const clean = `${name} ${brand ?? ''} ${description ?? ''} ${notes ?? ''}`.normalize('NFKC').replace(/[\p{Cf}\p{M}]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ')
  if (prohibited.test(clean)) return true
  const collapsed = clean.replace(/\b(?:[\p{L}]\s+){2,}[\p{L}]\b/gu, match => match.replace(/\s+/g, ''))
  return collapsed !== clean && prohibited.test(collapsed)
}
