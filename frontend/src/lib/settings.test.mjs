// Ajustes: seções e busca por nome. Roda com: npm test
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SETTINGS_SECTIONS, filterSections, findSection } from './settings.ts';

const slugs = (q) => filterSections(q).map((s) => s.slug);

describe('seções', () => {
  it('as 13 seções pedidas, com slugs únicos', () => {
    assert.equal(SETTINGS_SECTIONS.length, 13);
    assert.equal(new Set(SETTINGS_SECTIONS.map((s) => s.slug)).size, 13);
    assert.equal(findSection('agua')?.title, 'Água');
    assert.equal(findSection('nada'), undefined);
  });
});

describe('filterSections', () => {
  it('busca vazia devolve todas', () => assert.equal(slugs('  ').length, 13));
  it('acha pelo título, sem acento e sem diferenciar maiúsculas', () => {
    assert.deepEqual(slugs('agua'), ['agua']);
    assert.deepEqual(slugs('ÁGUA'), ['agua']);
    assert.equal(slugs('movimento')[0], 'movimento');
  });
  it('acha pelo nome de uma opção', () => {
    assert.ok(slugs('esconder calorias').includes('metas'));
    assert.ok(slugs('alto contraste').includes('acessibilidade'));
    assert.ok(slugs('excluir conta').includes('privacidade'));
    assert.ok(slugs('GLP-1').includes('suplementos'));
  });
  it('todas as palavras precisam aparecer; sem resultado devolve vazio', () => {
    assert.deepEqual(slugs('xyz'), []);
    assert.deepEqual(slugs('meta peso'), ['peso']);
  });
});
