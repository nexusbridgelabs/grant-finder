// Applicant entity types, and which Grants.gov applicant-type codes each one can apply under.
// Grants.gov codes: https://www.grants.gov/ (search filter "Eligibility").
// "likely" means the entity often qualifies under that code but it needs checking
// (for example a charter school run by a nonprofit operator applying as a 501(c)(3)).

export const ENTITY_TYPES = {
  individual: { label: 'Individual', codes: ['21'], likely: [] },
  small_business: { label: 'Small business (LLC or corporation)', codes: ['23'], likely: ['22'] },
  for_profit: { label: 'For-profit company (not small)', codes: ['22'], likely: [] },
  nonprofit_501c3: { label: 'Nonprofit 501(c)(3)', codes: ['12'], likely: [] },
  fiscal_sponsor: { label: 'Project under a fiscal sponsor (501(c)(3))', codes: ['12'], likely: [] },
  nonprofit_other: { label: 'Nonprofit without 501(c)(3)', codes: ['13'], likely: [] },
  charter_school: { label: 'Charter school', codes: ['05'], likely: ['12'] },
  school_district: { label: 'School district', codes: ['05'], likely: [] },
  higher_ed_public: { label: 'Public college or university', codes: ['06'], likely: [] },
  higher_ed_private: { label: 'Private college or university', codes: ['20'], likely: [] },
  city_government: { label: 'City or township government', codes: ['02'], likely: [] },
  county_government: { label: 'County government', codes: ['01'], likely: [] },
  tribal: { label: 'Tribal government or organization', codes: ['07', '11'], likely: [] },
};

export const GRANTS_GOV_APPLICANT_TYPES = {
  '00': 'State governments',
  '01': 'County governments',
  '02': 'City or township governments',
  '04': 'Special district governments',
  '05': 'Independent school districts',
  '06': 'Public and State controlled institutions of higher education',
  '07': 'Native American tribal governments (Federally recognized)',
  '08': 'Public and Indian housing authorities',
  '11': 'Native American tribal organizations (other than Federally recognized tribal governments)',
  '12': 'Nonprofits having a 501(c)(3) status with the IRS, other than institutions of higher education',
  '13': 'Nonprofits that do not have a 501(c)(3) status with the IRS, other than institutions of higher education',
  '20': 'Private institutions of higher education',
  '21': 'Individuals',
  '22': 'For profit organizations other than small businesses',
  '23': 'Small businesses',
  '25': 'Others (see text field entitled "Additional Information on Eligibility" for clarification)',
  '99': 'Unrestricted (i.e., open to any type of entity above), subject to any clarification in text field entitled "Additional Information on Eligibility"',
};

// Words that show up in free-text eligibility (state portals, funder pages) for each entity type.
export const ENTITY_TEXT_PATTERNS = {
  individual: /\bindividuals?\b|\bartists?\b|\bresidents?\b|\bpersons?\b/i,
  small_business: /\bsmall business(es)?\b|\bbusiness(es)?\b|\bfor[- ]profit\b|\bcompan(y|ies)\b|\bstartups?\b/i,
  for_profit: /\bfor[- ]profit\b|\bbusiness(es)?\b|\bcompan(y|ies)\b/i,
  nonprofit_501c3: /\bnon[- ]?profits?\b|501\s*\(c\)\s*\(3\)|\bcharitable\b/i,
  fiscal_sponsor: /\bnon[- ]?profits?\b|501\s*\(c\)\s*\(3\)|fiscal(ly)? spons/i,
  nonprofit_other: /\bnon[- ]?profits?\b/i,
  charter_school: /\bcharter schools?\b|\blocal educational? agenc(y|ies)\b|\bLEAs?\b|\bschools?\b|\bK-12\b/i,
  school_district: /\bschool districts?\b|\blocal educational? agenc(y|ies)\b|\bLEAs?\b|\bschools?\b|\bK-12\b/i,
  higher_ed_public: /\buniversit(y|ies)\b|\bcolleges?\b|\bhigher education\b/i,
  higher_ed_private: /\buniversit(y|ies)\b|\bcolleges?\b|\bhigher education\b/i,
  city_government: /\bcit(y|ies)\b|\bmunicipalit(y|ies)\b|\blocal governments?\b|\bpublic agenc(y|ies)\b/i,
  county_government: /\bcount(y|ies)\b|\blocal governments?\b|\bpublic agenc(y|ies)\b/i,
  tribal: /\btrib(e|es|al)\b/i,
};

export function entityLabel(type) {
  return ENTITY_TYPES[type]?.label || type;
}
