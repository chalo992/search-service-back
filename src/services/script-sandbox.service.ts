import { BadRequestException, Injectable } from '@nestjs/common';
import * as vm from 'node:vm';
import * as cheerio from 'cheerio';

export type ScriptKind = 'extractor' | 'pageResolver';

/** Nombres de función que se buscan en el snippet del usuario. */
const FUNCTION_NAMES: Record<ScriptKind, string[]> = {
  extractor: ['extract', 'extractor', 'documentExtractor'],
  pageResolver: ['pageResolver', 'resolver', 'resolvePages'],
};

export interface CrawlRequest {
  url: string;
  depth: number;
  site: { name: string; url: string };
}

export interface CrawlResponse {
  url: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  $: cheerio.CheerioAPI;
}

export type PreparedScript = (
  request: CrawlRequest,
  response: CrawlResponse,
) => Promise<unknown>;

// Compatibilidad con el ejemplo de la consigna: `$("a").each(function () { links.push(this.href) })`.
// En el navegador `this.href` existe; en cheerio no, así que se agrega un getter.
(() => {
  try {
    const element = cheerio.load('<a href="#"></a>')('a').get(0);
    const proto = element && Object.getPrototypeOf(element);
    if (proto && !('href' in proto)) {
      Object.defineProperty(proto, 'href', {
        get() {
          return this.attribs?.href;
        },
        configurable: true,
      });
    }
  } catch {
    /* no es crítico */
  }
})();

/**
 * Ejecuta los snippets JavaScript que registra el usuario (Document extractor
 * y Page resolver) dentro de un contexto `vm` aislado y con timeout.
 *
 * Dentro del snippet están disponibles: `cheerio`, `URL`, `URLSearchParams`, `console`.
 * Firma: function extract(request, response) / function pageResolver(request, response)
 *  - request:  { url, depth, site: { name, url } }
 *  - response: { url, status, headers, body, $ }  ($ = documento ya cargado con cheerio)
 *
 * IMPORTANTE: `vm` NO es un sandbox de seguridad fuerte. Sirve para aislar
 * variables y cortar loops infinitos, pero solo debería ejecutar scripts de
 * usuarios autenticados.
 */
@Injectable()
export class ScriptSandboxService {
  private readonly timeoutMs = Number(process.env.SCRIPT_TIMEOUT_MS) || 2000;
  private readonly callScript = new vm.Script('__fn(__request, __response)', {
    filename: 'call.js',
  });

  /** Valida el snippet al crear/editar un sitio (sintaxis + que defina la función). */
  validate(code: string, kind: ScriptKind): void {
    try {
      this.prepare(code, kind);
    } catch (err) {
      throw new BadRequestException(
        `${this.label(kind)} inválido: ${(err as Error).message}`,
      );
    }
  }

  /** Compila el snippet una vez y devuelve una función reutilizable para cada página. */
  prepare(code: string, kind: ScriptKind): PreparedScript {
    const context = vm.createContext({
      cheerio,
      URL,
      URLSearchParams,
      console: {
        log: () => undefined,
        warn: () => undefined,
        error: () => undefined,
      },
    });

    const names = FUNCTION_NAMES[kind];
    const finder = names
      .map((n) => `if (typeof ${n} === 'function') return ${n};`)
      .join(' ');
    let fn: unknown;
    try {
      fn = new vm.Script(
        `${code}\n;(function () { ${finder} return undefined; })()`,
        {
          filename: `${kind}.js`,
        },
      ).runInContext(context, { timeout: this.timeoutMs });
    } catch (err) {
      // Puede ser una función anónima/flecha suelta: "(request, response) => { ... }"
      fn = this.tryAsExpression(code, kind, context);
      if (typeof fn !== 'function') throw err;
    }
    if (typeof fn !== 'function')
      fn = this.tryAsExpression(code, kind, context);
    if (typeof fn !== 'function') {
      throw new Error(
        `el script debe declarar una función ${names.map((n) => `"${n}"`).join(' o ')}`,
      );
    }

    context.__fn = fn;
    return async (request, response) => {
      context.__request = request;
      context.__response = response;
      // La llamada es sincrónica y con timeout; si devuelve una Promise se espera.
      return await this.callScript.runInContext(context, {
        timeout: this.timeoutMs,
      });
    };
  }

  private tryAsExpression(
    code: string,
    kind: ScriptKind,
    context: vm.Context,
  ): unknown {
    try {
      return new vm.Script(`(${code}\n)`, {
        filename: `${kind}.js`,
      }).runInContext(context, {
        timeout: this.timeoutMs,
      });
    } catch {
      return undefined;
    }
  }

  private label(kind: ScriptKind) {
    return kind === 'extractor' ? 'extractorScript' : 'pageResolverScript';
  }
}
