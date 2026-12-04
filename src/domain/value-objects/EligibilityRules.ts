export interface EligibilityRules {
  requireEmail: boolean;
  requireFullName: boolean;
  requireValidCertificateName?: boolean;
  excludeTags: string[];
  includeOnlyTags: string[];
  excludedEmails?: string[];
  excludedEmailDomains?: string[];
}

export function defaultEligibilityRules(): EligibilityRules {
  return {
    requireEmail: true,
    requireFullName: true,
    excludeTags: [],
    includeOnlyTags: [],
  };
}
