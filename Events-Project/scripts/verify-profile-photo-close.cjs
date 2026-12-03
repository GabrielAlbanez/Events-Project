const assert = require('node:assert/strict'), fs = require('node:fs');
// iOS Safari can freeze the HeroUI modal exit animation, leaving the "sending" frame on screen after a
// successful save. A successful save remounts the confirmation modal (new key) so it leaves at once.
const page = fs.readFileSync('app/(private)/Profile/page.tsx', 'utf8');
const modal = page.match(/<ModalUniversal[^>]*>/)?.[0] ?? '';
const key = modal.match(/key=\{(\w+)\}/)?.[1];
assert.ok(key, 'the confirmation modal is keyed so a saved photo can remount it');
const success = page.slice(page.indexOf('toast.success("Foto atualizada com sucesso!")'), page.indexOf('} catch {', page.indexOf('toast.success("Foto atualizada com sucesso!")')));
const setter = 'set' + key[0].toUpperCase() + key.slice(1);
assert.ok(success.includes(setter + '('), 'a successful save changes the modal key');
assert.ok(success.includes('setIsModalOpen(false)'), 'a successful save still closes the modal');
const failure = page.slice(page.indexOf('setImageError("Não foi possível atualizar a foto'), page.indexOf('finally', page.indexOf('setImageError("Não foi possível atualizar a foto')));
assert.ok(!failure.includes(setter + '('), 'a failed upload keeps the modal open with its error');
console.log('PASS profile photo: a saved photo closes the confirmation at once, failures keep it open with the error.');
