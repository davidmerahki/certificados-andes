import { INameReviewQueue } from '../../../../domain/ports/INameReviewQueue';
import { ILearnWorldsClient } from '../../../../domain/ports/ILearnWorldsClient';
import { Student } from '../../../../domain/entities/Student';
import { NameReviewModel } from '../models/NameReviewModel';

/** Durable pending notices. A pending record is never reported as a delivered email. */
export class MongoNameReviewQueue implements INameReviewQueue {
  constructor(private readonly learnWorlds: ILearnWorldsClient) {}

  async flag(courseId: string, student: Student, reasons: string[]): Promise<void> {
    const user = await this.learnWorlds.getUser(student.learnWorldsUserId);
    if (!user) throw new Error('Cannot retrieve the participant document for name review');
    const snapshot = {
      name: student.fullName, email: student.email,
      identityDocument: user.identityDocument ?? '', reasons,
    };
    // Do not requeue an unchanged notice already sent by a configured dispatcher.
    const existing = await NameReviewModel.findOne({ courseId, studentId: student.id });
    const unchanged = existing && existing.name === snapshot.name && existing.email === snapshot.email &&
      existing.identityDocument === snapshot.identityDocument && JSON.stringify(existing.reasons) === JSON.stringify(reasons);
    await NameReviewModel.updateOne({ courseId, studentId: student.id }, {
      $set: { ...snapshot, status: unchanged && existing.status === 'notified' ? 'notified' : 'pending_notification' },
      $setOnInsert: { recipient: 'ruth@merahki.ai' },
    }, { upsert: true });
  }

  async resolve(courseId: string, studentId: string): Promise<void> {
    await NameReviewModel.updateOne({ courseId, studentId, status: { $ne: 'resolved' } }, { $set: { status: 'resolved' } });
  }
}
