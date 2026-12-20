import * as cheerio from 'cheerio';
import { ScriptSandboxService } from './script-sandbox.service';

const HTML = `<html><head><title>Inicio</title>
<meta name="description" content="Descripción de prueba"></head>
<body><p>Hola</p><a href="/page1">1</a><a href="https://example.com/page2">2</a></body></html>`;

// Snippets tal cual la consigna (completando el "let $=...")
const EXTRACTOR = `function extract(request, response){
  let $ = cheerio.load(response.body);
  return [{
    'name': $('title').text(),
    'url': request.url,
    'description': $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content') || $('p').text()
  }]
}`;

const RESOLVER = `function pageResolver(request,response){
  let $ = response.$;
  var links = [];
  $("a").each(function () { links.push(this.href); });
  return links
}`;

describe('ScriptSandboxService', () => {
  const sandbox = new ScriptSandboxService();
  const request = {
    url: 'https://example.com/',
    depth: 1,
    site: { name: 'x', url: 'https://example.com' },
  };
  const response = {
    url: request.url,
    status: 200,
    headers: {},
    body: HTML,
    $: cheerio.load(HTML),
  };

  it('ejecuta el Document extractor de la consigna', async () => {
    const run = sandbox.prepare(EXTRACTOR, 'extractor');
    const result = (await run(request, response)) as any[];
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      name: 'Inicio',
      url: 'https://example.com/',
      description: 'Descripción de prueba',
    });
  });

  it('ejecuta el Page resolver de la consigna (this.href)', async () => {
    const run = sandbox.prepare(RESOLVER, 'pageResolver');
    expect(await run(request, response)).toEqual([
      '/page1',
      'https://example.com/page2',
    ]);
  });

  it('acepta una función flecha suelta', async () => {
    const run = sandbox.prepare(
      `(req, res) => [{ name: res.$('title').text() }]`,
      'extractor',
    );
    expect(await run(request, response)).toEqual([{ name: 'Inicio' }]);
  });

  it('rechaza scripts con errores de sintaxis o sin función', () => {
    expect(() => sandbox.validate('function extract( {', 'extractor')).toThrow(
      /extractorScript inválido/,
    );
    expect(() => sandbox.validate('var a = 1;', 'extractor')).toThrow(
      /debe declarar una función/,
    );
  });

  it('corta loops infinitos por timeout', async () => {
    const run = sandbox.prepare(
      'function extract(){ while(true){} }',
      'extractor',
    );
    await expect(run(request, response)).rejects.toThrow(/timed out/);
  });

  it('no expone process ni require', async () => {
    const run = sandbox.prepare(
      'function extract(){ return [{ p: typeof process, r: typeof require }] }',
      'extractor',
    );
    expect(await run(request, response)).toEqual([
      { p: 'undefined', r: 'undefined' },
    ]);
  });
});
