import mongoose, { Schema } from 'mongoose';

const schema = new Schema({
  courseId: { type: String, required: true },
  studentId: { type: String, required: true },
  name: String,
  email: String,
  identityDocument: String,
  reasons: [String],
  recipient: { type: String, default: 'ruth@merahki.ai' },
  status: { type: String, enum: ['pending_notification', 'notified', 'resolved'], required: true },
}, { timestamps: true });
schema.index({ courseId: 1, studentId: 1 }, { unique: true });
export const NameReviewModel = mongoose.model('NameReview', schema);
