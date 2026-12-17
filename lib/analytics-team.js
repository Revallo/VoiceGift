import { createHash } from 'node:crypto';

// Stable account IDs, hashed to avoid storing team names and email addresses.
const team = new Set([
  '1010b825d34c554e3a858592e9c3a561869b54e5ac0a82c26eddc6d9c4b6e37a',
  '3910d69ed612665ca33e6357b3f13f5aa22147845cfdc416043a5b4d39ec2f71',
  '270417b48076fbd3086a0f4e7f594ad3e6379bc98beeb10b5768a98aaa3c1a9c',
  '7c7b951f93df8bbf6e216f5adb029f4ad2b901b466fe8b374f68f6ffba86a950',
  'cac66812705274bb559ee992ce67b412c80910bac910c28a8805633be47adafb',
  'df74695c889e5ea5ed20b81d311908bf58c320b266e0ea193361a1d0634326a3',
  '31abacebd977309f4fd6e729f34715ee67881b54e09669b4b9cc2cccdd0d4f12',
  '922d866d509314f0e186ca7090deacaa5f4ead6064751fa0a468485f2efd1297',
  'f69007faf6d89f0f4bb3b7cf3f87cd0ce4522aeb65aec02a69f63f6a34441344',
  '9eab277268ed3c157c194976df7524430b85fe306f3665b35ae28448c5390976',
]);

export function isTeam(id) {
  return Boolean(id) && team.has(createHash('sha256').update(String(id)).digest('hex'));
}
