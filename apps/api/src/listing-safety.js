const firearmsPattern = /\b(?:firearms?|guns?|handguns?|pistols?|revolvers?|rifles?|shotguns?|carbines?|snipers?|glocks?|ak\s*47|ar\s*15|ammo|ammunition|bullets?|cartridges?|gunpowder|explosives?|grenades?|bombs?|weapons?|crossbows?|machetes?|switchblades?|knives|daggers?|tasers?|stun\s+guns?|brass\s+knuckles?|pepper\s+spray)\b/i

const intoxicativesPattern = /\b(?:intoxicants?|intoxicatives?|intoxicating|alcohol|alcoholic|liquor|booze|beer|wine|vodka|whisky|whiskey|rum|gin|tequila|brandy|scotch|bourbon|cognac|champagne|hard\s+cider|alcoholic\s+cider|moonshine|toddy|feni|desi\s+daru|daru|sharab|narcotics?|opium|heroin|cocaine|crack|meth|methamphetamine|fentanyl|lsd|mdma|ecstasy|ketamine|cannabis|marijuana|weed|hashish|hash\s+oil|charas|ganja|bhang|vapes?|vaping|e\s*cigarettes?|cigarettes?|cigars?|tobacco|nicotine|gutkha|gutka|khaini|pan\s+masala|hookah|shisha|sedatives?|steroids?|unlabelled\s+drugs?|drugs?)\b/i

const hazardousPattern = /\b(?:poisons?|pesticides?|insecticides?|rodenticides?|bleach|cyanide|rat\s+poison)\b/i

function scanSafetyCategory(text) {
  if (firearmsPattern.test(text)) return 'firearms'
  if (intoxicativesPattern.test(text)) return 'intoxicatives'
  if (hazardousPattern.test(text)) return 'hazardous'
  return null
}

/**
 * Fast synchronous safety review flagging firearms/weapons, intoxicatives/alcohol/narcotics, and hazardous chemicals.
 * Normalizes obfuscated unicode and collapses letter-spaced bypass attempts (e.g. "p i s t o l", "v a p e").
 */
export function inspectListingSafety({ name, brand, description, notes }) {
  const clean = `${name} ${brand ?? ''} ${description ?? ''} ${notes ?? ''}`
    .normalize('NFKC')
    .replace(/[\p{Cf}\p{M}]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
  const direct = scanSafetyCategory(clean)
  if (direct) return { flagged: true, reason: direct }
  const collapsed = clean.replace(/\b(?:[\p{L}]\s+){2,}[\p{L}]\b/gu, match => match.replace(/\s+/g, ''))
  if (collapsed !== clean) {
    const spaced = scanSafetyCategory(collapsed)
    if (spaced) return { flagged: true, reason: spaced }
  }
  return { flagged: false, reason: null }
}

export function prohibitedListing(listing) {
  return inspectListingSafety(listing).flagged
}
