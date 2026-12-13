import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { arrayUnion, collection, doc, getDoc, getDocs, query, where, setDoc, updateDoc, deleteDoc, runTransaction } from 'firebase/firestore';

let env;
let admin;
let teacher;
let supporter;
let newcomer;
let guest;
const ref = (db, path) => doc(db, path);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-learn-quest',
    firestore: { rules: await readFile(process.env.FIRESTORE_RULES_PATH || 'firestore.rules', 'utf8') },
  });
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const role of ['admin', 'teacher', 'supporter']) {
      await setDoc(ref(db, `author/${role}`), { role, name: role });
    }
    await setDoc(ref(db, 'quizzes/teacher-quiz'), { authorId: 'teacher', hidden: true });
  });
  admin = env.authenticatedContext('admin').firestore();
  teacher = env.authenticatedContext('teacher').firestore();
  supporter = env.authenticatedContext('supporter').firestore();
  newcomer = env.authenticatedContext('newcomer').firestore();
  guest = env.unauthenticatedContext().firestore();
});

after(async () => { if (env) await env.cleanup(); });

test('new accounts can only create their own supporter profile', async () => {
  await assertFails(setDoc(ref(newcomer, 'author/newcomer'), { role: 'admin' }));
  await assertFails(setDoc(ref(newcomer, 'author/other'), { role: 'supporter' }));
  await assertSucceeds(setDoc(ref(newcomer, 'author/newcomer'), { role: 'supporter', name: '', email: '' }));
});

test('only admins may change other roles and users can edit their own abbreviation', async () => {
  await assertFails(updateDoc(ref(supporter, 'author/supporter'), { role: 'admin' }));
  await assertFails(updateDoc(ref(teacher, 'author/admin'), { role: 'supporter' }));
  await assertFails(updateDoc(ref(supporter, 'author/teacher'), { authorAbbreviation: 'X' }));
  await assertSucceeds(updateDoc(ref(supporter, 'author/supporter'), { authorAbbreviation: 'SP', updatedAt: Date.now() }));
  await assertFails(updateDoc(ref(admin, 'author/admin'), { role: 'supporter' }));
  await assertFails(updateDoc(ref(admin, 'author/newcomer'), { role: 'unknown' }));
  await assertSucceeds(updateDoc(ref(admin, 'author/newcomer'), { role: 'teacher' }));
  await assertSucceeds(updateDoc(ref(admin, 'author/newcomer'), { name: 'New name' }));
  await assertFails(deleteDoc(ref(supporter, 'author/admin')));
});

test('only admins can change challenges and system settings', async () => {
  for (const path of ['quizChallenges/test', 'systemConfig/test']) {
    await assertFails(setDoc(ref(guest, path), { value: true }));
    await assertFails(setDoc(ref(teacher, path), { value: true }));
    await assertFails(setDoc(ref(supporter, path), { value: true }));
    await assertSucceeds(setDoc(ref(admin, path), { value: true }));
    await assertSucceeds(getDoc(ref(guest, path)));
  }
});

test('quiz permissions are enforced and new non-admin quizzes start hidden', async () => {
  await assertFails(setDoc(ref(supporter, 'quizzes/visible'), { authorId: 'supporter', hidden: false }));
  await assertSucceeds(setDoc(ref(supporter, 'quizzes/own'), { authorId: 'supporter', hidden: true }));
  await assertFails(updateDoc(ref(supporter, 'quizzes/teacher-quiz'), { hidden: true, title: 'changed' }));
  await assertFails(updateDoc(ref(supporter, 'quizzes/own'), { hidden: false }));
  await assertSucceeds(updateDoc(ref(teacher, 'quizzes/teacher-quiz'), { title: 'changed' }));
  await assertSucceeds(updateDoc(ref(admin, 'quizzes/own'), { hidden: false }));
});

test('anonymous progress remains available', async () => {
  const progress = ref(guest, 'users/Hase-AbC123/progress/quiz');
  await assertSucceeds(setDoc(progress, { username: 'Hase-AbC123', quizId: 'quiz', questions: { q1: { answered: false } }, totalTries: 1, completed: false, lastUpdated: Date.now() }));
  await assertSucceeds(setDoc(progress, { questions: { q1: { answered: true } }, completed: true }, { merge: true }));
  await assertSucceeds(getDoc(progress));
  await assertSucceeds(deleteDoc(progress));
});

test('anonymous users can dismiss recommendations without losing existing fields', async () => {
  const user = ref(guest, 'users/Fuchs-AbC123');
  await assertSucceeds(setDoc(user, { createdAt: new Date() }));
  await assertSucceeds(setDoc(user, { dismissedQuizzes: arrayUnion('quiz') }, { merge: true }));
  await assertSucceeds(setDoc(user, { dismissedQuizzes: arrayUnion('quiz2') }, { merge: true }));
  await assertFails(updateDoc(user, { createdAt: new Date() }));
  await assertFails(updateDoc(user, { dismissedQuizzes: 'invalid' }));
  await assertFails(setDoc(ref(guest, 'users/Wolf-AbC123'), { createdAt: 'invalid' }));
  await assertFails(setDoc(ref(guest, 'users/Baer-AbC123'), { extra: 'invalid' }));
  await assertSucceeds(setDoc(ref(guest, 'users/Katze-AbC123'), { dismissedQuizzes: arrayUnion('quiz') }, { merge: true }));
});

test('legacy progress and reversed quizzes remain writable', async () => {
  const legacy = ref(guest, 'users/Hase-AbC123/progress/old');
  await assertSucceeds(setDoc(legacy, { username: 'Hase-AbC123', quizId: 'old', answers: [true, false], solvedQuestions: ['q1'], totalTries: 2, lastUpdated: 123 }));
  await assertSucceeds(setDoc(legacy, { questions: { q1: { answered: true } }, completed: true }, { merge: true }));
  const reversed = ref(guest, 'users/Hase-AbC123/progress/quiz_reversed');
  await assertSucceeds(setDoc(reversed, { username: 'Hase-AbC123', quizId: 'quiz_reversed', questions: {}, totalTries: 0, completed: false, lastUpdated: 123 }));
});

test('anonymous writes reject invalid paths, fields, identities and oversized collections', async () => {
  const data = { username: 'Hase-AbC123', quizId: 'quiz', questions: {}, totalTries: 1, completed: false, lastUpdated: 123 };
  await assertFails(setDoc(ref(guest, 'users/invalid/progress/quiz'), data));
  await assertFails(deleteDoc(ref(guest, 'users/invalid/progress/quiz')));
  await assertFails(setDoc(ref(guest, 'users/Hase-AbC123/progress/quiz'), { ...data, username: 'Fuchs-AbC123' }));
  await assertFails(setDoc(ref(guest, 'users/Hase-AbC123/progress/quiz'), { ...data, quizId: 'other' }));
  await assertFails(setDoc(ref(guest, 'users/Hase-AbC123/progress/quiz'), { ...data, extra: true }));
  await assertFails(setDoc(ref(guest, 'users/Hase-AbC123/progress/quiz'), { ...data, completed: 'yes' }));
  await assertFails(setDoc(ref(guest, 'users/Hase-AbC123/progress/quiz'), { ...data, questions: Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`q${i}`, {}])) }));
  await assertFails(setDoc(ref(guest, 'users/Hase-AbC123/dismissed/quiz'), { arbitrary: true }));
});

test('compatibility: first login, role lookup and abbreviation workflow', async () => {
  const db = env.authenticatedContext('compat-user').firestore();
  const author = ref(db, 'author/compat-user');
  await assertSucceeds(getDoc(author));
  await assertSucceeds(setDoc(author, { name: '', email: 'user@example.test', role: 'supporter' }));
  await assertSucceeds(getDoc(author));
  await assertSucceeds(getDocs(query(collection(db, 'author'), where('authorAbbreviation', '==', 'CU'))));
  await assertSucceeds(setDoc(author, { authorAbbreviation: 'CU', updatedAt: Date.now() }, { merge: true }));
});

test('compatibility: admin manages names, roles, challenges and settings', async () => {
  await assertSucceeds(getDocs(collection(admin, 'author')));
  await assertSucceeds(updateDoc(ref(admin, 'author/teacher'), { name: 'Updated teacher' }));
  await assertSucceeds(updateDoc(ref(admin, 'author/teacher'), { role: 'supporter' }));
  await assertSucceeds(updateDoc(ref(admin, 'author/teacher'), { role: 'teacher' }));
  for (const path of ['quizChallenges/compat', 'systemConfig/compat']) {
    await assertSucceeds(setDoc(ref(admin, path), { value: true }));
    await assertSucceeds(updateDoc(ref(admin, path), { value: false }));
    await assertSucceeds(getDoc(ref(guest, path)));
    await assertSucceeds(deleteDoc(ref(admin, path)));
  }
});

test('compatibility: each role can create and edit its own hidden quiz', async () => {
  for (const [db, uid] of [[admin, 'admin'], [teacher, 'teacher'], [supporter, 'supporter']]) {
    const quiz = ref(db, `quizzes/compat-${uid}`);
    await assertSucceeds(setDoc(quiz, { authorId: uid, hidden: true, title: 'Quiz' }));
    await assertSucceeds(getDoc(quiz));
    await assertSucceeds(setDoc(quiz, { title: 'Updated' }, { merge: true }));
    await assertSucceeds(runTransaction(db, async (transaction) => {
      await transaction.get(quiz);
      transaction.update(quiz, { editLock: { userId: uid }, updatedAt: Date.now() });
    }));
    await assertSucceeds(setDoc(quiz, { editLock: null, updatedAt: Date.now() }, { merge: true }));
  }
  await assertSucceeds(deleteDoc(ref(teacher, 'quizzes/compat-teacher')));
  await assertSucceeds(deleteDoc(ref(admin, 'quizzes/compat-supporter')));
});
