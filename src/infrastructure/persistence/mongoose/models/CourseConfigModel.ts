import mongoose, { Schema, Document } from 'mongoose';

export interface CourseConfigDocument extends Omit<Document, '_id'> {
  _id: string;
  learnWorldsCourseId: string;
  name: string;
  description?: string;
  status: string;
  pokTemplateId?: string;
  emitterOrganization?: string;
  completionRequirements: {
    minProgressPercent: number;
    requireCompletedStatus: boolean;
    minCompletedUnits?: number;
    requiredAssessments?: { unitIds: string[]; minScorePercent: number; useBestAttempt?: boolean };
  };
  eligibilityRules: {
    requireEmail: boolean;
    requireFullName: boolean;
    requireValidCertificateName?: boolean;
    excludeTags: string[];
    includeOnlyTags: string[];
    excludedEmails?: string[];
    excludedEmailDomains?: string[];
  };
  deliveryConfig: {
    sendEmail: boolean;
    locale?: string;
    tags: string[];
    nameFormat?: 'original' | 'title_case';
    completionDateField?: string;
    completionDateFormat?: 'month_year' | 'date';
    completionTimeZone?: string;
    testRecipientEmail?: string;
    pokPageId?: string;
  };
  recertificationPolicy: {
    enabled: boolean;
    cycleDurationDays: number | null;
    allowManualNewCycle: boolean;
  };
  syncConfig: {
    includeInNightlySync: boolean;
    batchSize?: number;
    schedule?: 'nightly' | 'weekly_friday';
  };
  activatedAt?: Date;
  configVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const CourseConfigSchema = new Schema<CourseConfigDocument>(
  {
    _id: { type: String },
    learnWorldsCourseId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    description: String,
    status: {
      type: String,
      enum: ['active', 'inactive', 'archived', 'draft'],
      default: 'draft',
      index: true,
    },
    pokTemplateId: String,
    emitterOrganization: String,
    completionRequirements: {
      minProgressPercent: { type: Number, default: 100 },
      requireCompletedStatus: { type: Boolean, default: true },
      minCompletedUnits: Number,
      requiredAssessments: {
        type: new Schema({ unitIds: { type: [String], required: true }, minScorePercent: { type: Number, required: true, min: 0, max: 100 }, useBestAttempt: Boolean }, { _id: false }),
        default: undefined,
      },
    },
    eligibilityRules: {
      requireEmail: { type: Boolean, default: true },
      requireFullName: { type: Boolean, default: true },
      requireValidCertificateName: Boolean,
      excludeTags: { type: [String], default: [] },
      includeOnlyTags: { type: [String], default: [] },
      excludedEmails: { type: [String], default: [] },
      excludedEmailDomains: { type: [String], default: [] },
    },
    deliveryConfig: {
      sendEmail: { type: Boolean, default: true },
      locale: String,
      tags: { type: [String], default: [] },
      nameFormat: { type: String, enum: ['original', 'title_case'] },
      completionDateField: String,
      completionDateFormat: { type: String, enum: ['month_year', 'date'] },
      completionTimeZone: String,
      testRecipientEmail: String,
      pokPageId: String,
    },
    recertificationPolicy: {
      enabled: { type: Boolean, default: false },
      cycleDurationDays: { type: Number, default: null },
      allowManualNewCycle: { type: Boolean, default: true },
    },
    syncConfig: {
      schedule: { type: String, enum: ['nightly', 'weekly_friday'] },
      includeInNightlySync: { type: Boolean, default: true },
      batchSize: Number,
    },
    activatedAt: Date,
    configVersion: { type: Number, default: 1 },
  },
  { timestamps: true },
);

CourseConfigSchema.index({ status: 1, 'syncConfig.includeInNightlySync': 1 });

export const CourseConfigModel = mongoose.model<CourseConfigDocument>(
  'CourseConfig',
  CourseConfigSchema,
);
