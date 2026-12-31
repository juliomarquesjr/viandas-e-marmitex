import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseFormatting, stripFormatting } from '../lib/messages/format';
import { splitLinks } from '../lib/messages/links';

const hrefs = (text: string) => splitLinks(text).flatMap((p) => p.href ?? []);

describe('links nas mensagens', () => {
  it('separa o endereço do texto em volta, sem perder nada', () => {
    const text = 'Olha: https://exemplo.com/a?b=1&c=2, viu?';
    assert.deepEqual(splitLinks(text), [
      { text: 'Olha: ' },
      { text: 'https://exemplo.com/a?b=1&c=2', href: 'https://exemplo.com/a?b=1&c=2' },
      { text: ', viu?' },
    ]);
  });

  it('aceita endereço sem https://', () => {
    assert.deepEqual(hrefs('www.exemplo.com.br e wa.me/5562999998888'), ['https://www.exemplo.com.br/', 'https://wa.me/5562999998888']);
    assert.deepEqual(hrefs('maps.app.goo.gl/AbC1 exemplo.com.br.'), ['https://maps.app.goo.gl/AbC1', 'https://exemplo.com.br/']);
  });

  it('não confunde e-mail, valores nem erro de digitação com link', () => {
    for (const text of ['maria@exemplo.com.br', 'maria.souza@exemplo.com/x', 'R$ 12.50/dia', 'chegou.com certeza', 'ok.me liga', 'javascript:alert(1)', 'https://']) {
      assert.deepEqual(hrefs(text), [], text);
    }
  });

  it('parênteses: tira o da frase e mantém o do endereço', () => {
    assert.deepEqual(hrefs('(https://exemplo.com/a)'), ['https://exemplo.com/a']);
    assert.deepEqual(hrefs('https://exemplo.com/a_(b)'), ['https://exemplo.com/a_(b)']);
  });

  it('a formatação não quebra o endereço', () => {
    const url = 'https://instagram.com/_maria_';
    assert.deepEqual(parseFormatting(url), [{ type: 'text', text: url }]);
    assert.equal(stripFormatting(`veja ${url} *hoje*`), `veja ${url} hoje`);
    assert.deepEqual(parseFormatting('*https://exemplo.com*'), [{ type: 'bold', children: [{ type: 'text', text: 'https://exemplo.com' }] }]);
  });
});
