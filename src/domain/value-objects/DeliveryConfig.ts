export interface DeliveryConfig {
  sendEmail: boolean;
  locale?: string;
  tags: string[];
  nameFormat?: 'original' | 'title_case';
  completionDateField?: string;
  completionTimeZone?: string;
  testRecipientEmail?: string;
}

export function defaultDeliveryConfig(): DeliveryConfig {
  return {
    sendEmail: true,
    tags: [],
  };
}
