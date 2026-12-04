import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createTestRepos } from '../helpers/InMemoryRepositories';
import { createContainer } from '../../src/infrastructure/di/container';
import { createApp } from '../../src/presentation/http/app';
import { loadConfig } from '../../src/infrastructure/config/env';
import { CourseConfig } from '../../src/domain/entities/CourseConfig';
import { Certification } from '../../src/domain/entities/Certification';
import { Student } from '../../src/domain/entities/Student';
async function setup() {
 const d=createTestRepos();
 d.pok.templates.set('template', { id: 'template', name: 'Certificate', fields: [] });
 const course=CourseConfig.create({id:'course',learnWorldsCourseId:'lw',name:'Course',pokTemplateId:'template'});course.activate();await d.courses.save(course);
 const student=Student.create({id:'student',learnWorldsUserId:'user',email:'student@example.test',firstName:'First',lastName:'Last'});await d.students.save(student);
 d.learnWorlds.courseUsers.set('lw',[{id:'user',email:student.email,firstName:'First',lastName:'Last'}]);
 d.learnWorlds.progressByUser.set('user',[{courseId:'lw',userId:'user',progressRate:100,status:'completed',completedUnits:5,totalUnits:5}]);
 const config=loadConfig();config.sync.simulationMode=false;
 const c=createContainer({...d,config});
 const certification=(cycle:string)=>Certification.createEligible({id:'cert-'+cycle,studentId:student.id,courseConfigId:course.id,learnWorldsCourseId:'lw',certificationCycle:cycle,pokTemplateId:'template',configVersionAtEmission:1});
 return {d,c,certification};
}
afterEach(()=>vi.unstubAllEnvs());
describe('Automatic certification recovery',()=>{
 it('keeps weekly courses out of the nightly run and emits them once through the protected Friday endpoint',async()=>{
  vi.stubEnv('CRON_SECRET','test-cron-secret');
  const {d,c}=await setup();
  const weekly=CourseConfig.create({id:'weekly',learnWorldsCourseId:'lw-weekly',name:'Weekly Course',pokTemplateId:'template',syncConfig:{includeInNightlySync:true,schedule:'weekly_friday'}});
  weekly.activate();await d.courses.save(weekly);
  d.learnWorlds.courseUsers.set('lw-weekly',[{id:'user',email:'student@example.test',firstName:'First',lastName:'Last'}]);
  d.learnWorlds.progressByUser.get('user')!.push({courseId:'lw-weekly',userId:'user',progressRate:100,status:'completed',completedUnits:8,totalUnits:8});
  const app=createApp(c);
  expect((await request(app).get('/api/cron/sync-weekly')).status).toBe(401);
  const nightly=await request(app).get('/api/cron/sync').set('Authorization','Bearer test-cron-secret');
  expect(nightly.body.data.totalEmitted).toBe(1);
  expect(d.pok.emissions.map(r=>r.credential.title)).toEqual(['Course']);
  const friday=await request(app).get('/api/cron/sync-weekly').set('Authorization','Bearer test-cron-secret');
  expect(friday.status).toBe(202);expect(friday.body.data.totalEmitted).toBe(1);
  expect(d.pok.emissions.map(r=>r.credential.title)).toEqual(['Course','Weekly Course']);
  await request(app).get('/api/cron/sync-weekly').set('Authorization','Bearer test-cron-secret');
  expect(d.pok.emissions).toHaveLength(2);
 });
 it('does not emit a weekly course awaiting approval',async()=>{
  const {d,c}=await setup();
  const course=await d.courses.findById('course');
  course!.updateConfiguration({syncConfig:{includeInNightlySync:false,schedule:'weekly_friday'}});await d.courses.save(course!);
  const run=await c.useCases.runSynchronization.execute({schedule:'weekly_friday',simulation:false,syncStudents:false});
  expect(run.totalEmitted).toBe(0);expect(d.pok.emissions).toHaveLength(0);
 });
 it('authenticates the Vercel cron secret and skips unrelated school users',async()=>{
  vi.stubEnv('CRON_SECRET','test-cron-secret');const {d,c}=await setup();
  const globalSync=vi.spyOn(d.learnWorlds,'listUsers').mockRejectedValue(new Error('unrelated school sync failed'));
  const app=createApp(c);
  expect((await request(app).get('/api/cron/sync')).status).toBe(401);
  const response=await request(app).get('/api/cron/sync').set('Authorization','Bearer test-cron-secret');
  expect(response.status).toBe(202);expect(response.body.data.totalEmitted).toBe(1);expect(globalSync).not.toHaveBeenCalled();
 });
 it('does not duplicate a manual certificate when recertification is disabled',async()=>{
  const {d,c,certification}=await setup();const old=certification('manual-legacy');old.markPendingEmission();old.markEmitted('pok-existing');await d.certifications.save(old);
  const run=await c.useCases.runSynchronization.execute({simulation:false,syncStudents:false});
  expect(run.totalEmitted).toBe(0);expect(d.pok.emissions).toHaveLength(0);
 });
 it('converts a simulation into a real emission and does not emit again on the next sync',async()=>{
  const {d,c,certification}=await setup();const simulated=certification('default');simulated.markSimulated();await d.certifications.save(simulated);
  await c.useCases.runSynchronization.execute({simulation:false,syncStudents:false});
  expect(d.certifications.all()[0].simulated).toBe(false);expect(d.pok.emissions).toHaveLength(1);
  await c.useCases.runSynchronization.execute({simulation:false,syncStudents:false});expect(d.pok.emissions).toHaveLength(1);
 });
 it('retries a failed emission with the same identity',async()=>{
  const {d,c,certification}=await setup();const failed=certification('default');failed.markPendingEmission();failed.markFailed('temporary failure');await d.certifications.save(failed);
  const run=await c.useCases.runSynchronization.execute({simulation:false,syncStudents:false});expect(run.totalEmitted).toBe(1);expect(d.certifications.all()).toHaveLength(1);expect(d.certifications.all()[0].attemptCount).toBe(2);
 });
});
