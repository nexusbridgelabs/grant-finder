// Sample records shaped like the live APIs, for offline tests.
export const ggHits = [
  { id: '350001', number: 'ED-GRANTS-2027-001', title: 'STEM Robotics Education Expansion for K-12 Schools', agencyCode: 'ED', agencyName: 'Department of Education', openDate: '11/01/2026', closeDate: '03/15/2099', oppStatus: 'posted', docType: 'synopsis', alnist: ['84.305'] },
  { id: '350002', number: 'DE-FOA-0009999', title: 'Solar Energy Technologies Office SBIR Phase I', agencyCode: 'DOE-GFO', agencyName: 'Department of Energy', openDate: '11/10/2026', closeDate: '02/01/2099', oppStatus: 'posted', docType: 'synopsis', alnist: ['81.087'] },
  { id: '350003', number: 'NIH-RFA-99-001', title: 'Biomedical Research Training', agencyCode: 'HHS-NIH11', agencyName: 'National Institutes of Health', openDate: '11/10/2026', closeDate: '02/01/2099', oppStatus: 'posted', docType: 'synopsis', alnist: ['93.859'] },
  { id: '350004', number: 'OLD-1', title: 'Expired robotics program', agencyCode: 'ED', agencyName: 'Department of Education', openDate: '01/01/2020', closeDate: '01/01/2021', oppStatus: 'posted', docType: 'synopsis', alnist: [] },
];

export const ggDetails = {
  350001: { synopsis: { awardFloor: '50000', awardCeiling: '250000', estimatedFunding: '5000000', numberOfAwards: '25', synopsisDesc: '<p>Supports robotics, engineering and computer science courses in K-12 schools, including charter schools.</p>', applicantTypes: [{ id: '05', description: 'Independent school districts' }, { id: '12', description: 'Nonprofits having a 501(c)(3) status with the IRS, other than institutions of higher education' }], fundingActivityCategories: [{ id: 'ED', description: 'Education' }] } },
  350002: { synopsis: { awardFloor: '100000', awardCeiling: '200000', synopsisDesc: 'Phase I SBIR awards for solar photovoltaic research and development, testing and technology demonstration.', applicantTypes: [{ id: '23', description: 'Small businesses' }], fundingActivityCategories: [{ id: 'EN', description: 'Energy' }] } },
  350003: { synopsis: { awardCeiling: '500000', synopsisDesc: 'Research training.', applicantTypes: [{ id: '99', description: 'Unrestricted' }] } },
};

export const caRecords = [
  { PortalID: '88001', Title: 'California Clean Energy Innovation Grants', Status: 'active', AgencyDept: 'California Energy Commission', Purpose: 'Fund solar and energy storage development and testing in California communities.', Description: 'Pilot and demonstration projects.', ApplicantType: 'Business, Nonprofit, Public Agency', Geography: 'California', EstAvailFunds: '$4,000,000', EstAmounts: 'Between $50,000 and $500,000', EstAwards: '12', ApplicationDeadline: '2099-04-30 23:59:00', GrantURL: 'https://example.ca.gov/clean-energy' },
  { PortalID: '88002', Title: 'Library Arts Grant', Status: 'closed', AgencyDept: 'State Library', Purpose: 'Arts.', ApplicantType: 'Public Agency', EstAmounts: '$10,000', ApplicationDeadline: '2020-01-01' },
];

export const stubDiscovery = {
  searchGrantsGov: async () => ggHits,
  fetchGrantsGovDetail: async (id) => ggDetails[id] || null,
  searchCAGrants: async () => caRecords.filter((r) => r.Status !== 'closed'),
};
