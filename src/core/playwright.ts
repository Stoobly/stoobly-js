import { INTERCEPT_ACTIVE } from "@constants/custom_headers";
import { InterceptMode } from "@constants/intercept";

import { InterceptorSettings } from "../types/settings";
import {Page, Route as PlaywrightRoute, Request as PlaywrightRequest, BrowserContext } from "../types/playwright";
import {scenarioNameFromFileAndTitle} from "../utils/scenario-name";
import {setTestFramework, PLAYWRIGHT_FRAMEWORK} from "../utils/test-detection";
import {Interceptor} from "./interceptor";

export class Playwright extends Interceptor {
  private appliedPlaywright: boolean = false;
  private pageHandlers: Map<string, (route: PlaywrightRoute, req: PlaywrightRequest) => Promise<void>> = new Map();
  private contextHandlers: Map<string, (route: PlaywrightRoute, req: PlaywrightRequest) => Promise<void>> = new Map();
  private stalePages: Array<{ page: Page; handlers: Map<string, (route: PlaywrightRoute, req: PlaywrightRequest) => Promise<void>> }> = [];
  private staleContexts: Array<{ context: BrowserContext; handlers: Map<string, (route: PlaywrightRoute, req: PlaywrightRequest) => Promise<void>> }> = [];
  private closedContexts: WeakSet<BrowserContext> = new WeakSet();
  private contextCloseListeners: WeakMap<BrowserContext, () => void> = new WeakMap();
  private _page: Page | null = null;
  private _context: BrowserContext | null = null;

  constructor(settings: InterceptorSettings) {
    super(settings);

    setTestFramework(PLAYWRIGHT_FRAMEWORK);
  }

  withScenarioNameFromTest(testInfo: { file: string; title: string }) {
    this.withScenarioName(scenarioNameFromFileAndTitle(testInfo.file, testInfo.title));

    return this;
  }

  withPage(page: Page) {
    this.page = page;

    return this;
  }

  withContext(context: BrowserContext) {
    this.context = context;

    return this;
  }

  get page() {
    if (!this._page) {
      throw new Error("Page is required. Call withPage() to set the page.");
    }

    return this._page;
  }

  // Sets the current page for request interception.
  // If the page changes, the previous page's routes are queued and unrouted on the next enable()/disable().
  set page(page: Page) {
    if (this._page && this._page !== page) {
      if (this.pageHandlers.size) {
        // Remember the old page's routes so restore() can unroute them
        this.stalePages.push({ page: this._page, handlers: this.pageHandlers });
      }
      this.pageHandlers = new Map();
    }

    this._page = page;
  }

  get context() {
    return this._context;
  }

  // Sets the browser context for request interception.
  // This enables intercepting requests from browser extensions, service workers, and all pages in the context.
  set context(context: BrowserContext | null) {
    // If the context changes, the previous context's routes are queued and unrouted on the next enable()/disable().
    if (this._context && this._context !== context) {
      if (this.contextHandlers.size) {
        // Remember the old context's routes so restore() can unroute them
        this.staleContexts.push({ context: this._context, handlers: this.contextHandlers });
      }
      this.contextHandlers = new Map();
    }

    this._context = context;
  }

  /**
   * Applies HTTP request interception to the configured Playwright `Page` and/or `BrowserContext`.
   *
   * Behavior:
   * - Restores any prior routes to avoid duplicates, then registers fresh routes on the active page/context.
   * - Normalizes and stores URL patterns from `settings.urls` if provided, otherwise uses constructor `settings.urls`.
   * - For matching requests, injects Stoobly headers and applies URL-specific options (match/rewrite rules, fixtures).
   * - Applies header-backed settings with stable precedence: explicit `settings` > fluent headers > constructor defaults.
   * - Establishes/returns a session ID (explicit `settings.sessionId` > fluent `.withSessionId()` >
   *   constructor `sessionId` > auto-generated timestamp).
   *
   * Requirements:
   * - Call `.withPage(page)` and/or `.withContext(context)` before applying to define interception targets.
   *
   * Parameters:
   * - settings (optional): Partial<InterceptorSettings>
   *   - urls?: (string | RegExp | InterceptorUrl)[] — URL filters to intercept
   *   - mode?: InterceptMode — proxy mode (develop, mock, record, test)
   *   - mock?: { policy?: MockPolicy }
   *   - record?: { order?: RecordOrder; policy?: RecordPolicy; strategy?: RecordStrategy }
   *   - test?: { policy?: TestPolicy; strategy?: TestStrategy }
   *   - openApiSpecificationPath?: string
   *   - publicDirectoryPath?: string
   *   - responseFixturesPath?: string
   *   - scenarioKey?: string
   *   - scenarioName?: string
   *   - sessionId?: string
   *
   * Returns:
   * - Promise<string> — the current session ID
   *
   * Notes:
   * - Use `.enable()` instead for clarity; `enable()` is an alias.
   *
   * @deprecated Use `enable()` instead. `enable()` is an alias provided for clarity.
   */
  async apply(settings?: Partial<InterceptorSettings>) {
    await this.restore();

    // After clearing intercepts on old urls, apply intercepts on new urls
    this.urls = this.normalizeUrls(settings?.urls ?? this.settings.urls);

    await this.decorate();

    this.headers[INTERCEPT_ACTIVE] = '1';
    this.withSettings(settings);

    return this.applySession(settings);
  }

  // @deprecated Use `enableForPage()` instead. `enableForPage()` is an alias provided for clarity.
  async applyToPage(page: Page, settings?: Partial<InterceptorSettings>) {
    this.withPage(page);
    return await this.apply(settings);
  }

  // @deprecated Use `enableForContext()` instead. `enableForContext()` is an alias provided for clarity.
  async applyToContext(context: BrowserContext, settings?: Partial<InterceptorSettings>) {
    this.withContext(context);
    return await this.apply(settings);
  }

  /**
   * Clears all Playwright request interceptors and resets the interceptor session state.
   *
   * Effects:
   * - Unroutes all previously registered page/context routes.
   * - Stops injecting Stoobly headers into subsequent Playwright requests.
   * - Resets internal session state so a new session ID will be chosen on the next `apply()`/`enable()`.
   *
   * Notes:
   * - Does not clear configured URLs or fluent header settings; those persist for the next `apply()`/`enable()`.
   *
   * Returns:
   * - Promise<void>
   *
   * @deprecated Use `disable()` instead. `disable()` is an alias for clarity and consistency with `enable()`.
   */
  async clear() {
    await this.restore();
    delete this.headers[INTERCEPT_ACTIVE];
    this.clearSession();
  }

  async disable() {
    return await this.clear();
  }

  async enable(settings?: Partial<InterceptorSettings>) {
    return await this.apply(settings);
  }

  async enableForPage(page: Page, settings?: Partial<InterceptorSettings>) {
    this.withPage(page);
    return await this.enable(settings);
  }

  async enableForContext(context: BrowserContext, settings?: Partial<InterceptorSettings>) {
    this.withContext(context);
    return await this.enable(settings);
  }

  // Applies HTTP request interception to the current page and/or context.
  // Sets URL filters if provided, and decorates Playwright to inject custom headers.
  protected async decorate() {
    // Apply to page if set
    if (this._page && !this._page.isClosed()) {
      await this.decoratePlaywright(this._page, this.pageHandlers);
    }

    // Apply to context if set
    if (this._context) {
      this.watchContextClose(this._context);
      await this.decoratePlaywright(this._context, this.contextHandlers);
    }
  } 

  // Clears all HTTP request interceptors. Unroutes all registered routes and resets the
  // appliedPlaywright flag. Returns a promise resolving to the session ID.
  protected async restore() {
    // Unroute pages that were switched away from
    for (const { page, handlers } of this.stalePages.splice(0)) {
      if (!page.isClosed()) {
        await this.restoreTarget(page, handlers);
      }
    }

    // Unroute contexts that were switched away from
    for (const { context, handlers } of this.staleContexts.splice(0)) {
      if (!this.closedContexts.has(context)) {
        await this.restoreTarget(context, handlers);
      }

      if (context !== this._context) {
        this.unwatchContextClose(context);
      }
    }

    if (!this.appliedPlaywright) {
      return;
    }

    // Restore page routes
    if (this._page && !this._page.isClosed()) {
      await this.restoreTarget(this._page, this.pageHandlers);
    }

    // Restore context routes
    if (this._context) {
      await this.restoreTarget(this._context, this.contextHandlers);
    }
    
    this.appliedPlaywright = false;
  }

  // BrowserContext has no isClosed(), so track its 'close' event instead
  private watchContextClose(context: BrowserContext) {
    if (this.contextCloseListeners.has(context) || typeof context.on !== 'function') {
      return;
    }

    const listener = () => {
      this.closedContexts.add(context);
      this.unwatchContextClose(context);
    };
    this.contextCloseListeners.set(context, listener);
    context.on('close', listener);
  }

  // Removes the 'close' listener so the context no longer holds a reference to this interceptor
  private unwatchContextClose(context: BrowserContext) {
    const listener = this.contextCloseListeners.get(context);
    if (!listener) {
      return;
    }

    this.contextCloseListeners.delete(context);
    context.off?.('close', listener);
  }

  private async restoreTarget(
    target: Page | BrowserContext,
    handlers: Map<string, (route: PlaywrightRoute, req: PlaywrightRequest) => Promise<void>>
  ) {
    for (const interceptorUrl of this.urls) {
      const pattern = interceptorUrl.pattern;
      // Use the same stable string key as in decoratePlaywright
      const mapKey = pattern instanceof RegExp ? pattern.source : pattern;
      const handler = handlers.get(mapKey);
      if (!handler) {
        continue;
      }

      try {
        await target.unroute(pattern, handler);
      } catch (error) {
        // Ignore errors if context/page is already closed
        console.warn('Failed to unroute:', (error as Error).message);
      }

      handlers.delete(mapKey);
    }
  }

  private async decoratePlaywright(
    target: Page | BrowserContext,
    handlers: Map<string, (route: PlaywrightRoute, req: PlaywrightRequest) => Promise<void>>
  ) {
    const urlsToVisit = this.urlsToVisit;

    // Register routes on the current page or context
    for (const interceptorUrl of this.urls) {
      const pattern = interceptorUrl.pattern;
      const handler = async (route: PlaywrightRoute, req: PlaywrightRequest) => {
        const headers = this.decorateHeaders(req.headers());
        this.applyUrlSpecificHeaders(headers, interceptorUrl);
        this.applyRequestSequenceIdHeader(headers, req.method(), req.url());
        this.filterOverwriteHeader(headers, pattern, urlsToVisit);

        await route.continue({ headers: headers });
      }
      
      // Use a stable string key for the Map
      const mapKey = pattern instanceof RegExp ? pattern.source : pattern;
      
      try {
        await target.route(pattern, handler);
        handlers.set(mapKey, handler);
      } catch (error) {
        // Ignore errors if context/page is already closed
        console.warn('Failed to route:', (error as Error).message);
      }
    }

    this.appliedPlaywright = true;
  }
}
