"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/lib/db.ts
var import_client, globalForPrisma, prisma;
var init_db = __esm({
  "src/lib/db.ts"() {
    "use strict";
    import_client = require("@prisma/client");
    globalForPrisma = globalThis;
    prisma = globalForPrisma.prisma ?? new import_client.PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"]
    });
    if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/compiled/@edge-runtime/cookies/index.js
var require_cookies = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/compiled/@edge-runtime/cookies/index.js"(exports2, module2) {
    "use strict";
    var __defProp2 = Object.defineProperty;
    var __getOwnPropDesc2 = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames2 = Object.getOwnPropertyNames;
    var __hasOwnProp2 = Object.prototype.hasOwnProperty;
    var __export2 = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps2 = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames2(from))
          if (!__hasOwnProp2.call(to, key) && key !== except)
            __defProp2(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc2(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS2 = (mod) => __copyProps2(__defProp2({}, "__esModule", { value: true }), mod);
    var src_exports = {};
    __export2(src_exports, {
      RequestCookies: () => RequestCookies,
      ResponseCookies: () => ResponseCookies,
      parseCookie: () => parseCookie,
      parseSetCookie: () => parseSetCookie,
      stringifyCookie: () => stringifyCookie
    });
    module2.exports = __toCommonJS2(src_exports);
    function stringifyCookie(c) {
      var _a;
      const attrs = [
        "path" in c && c.path && `Path=${c.path}`,
        "expires" in c && (c.expires || c.expires === 0) && `Expires=${(typeof c.expires === "number" ? new Date(c.expires) : c.expires).toUTCString()}`,
        "maxAge" in c && typeof c.maxAge === "number" && `Max-Age=${c.maxAge}`,
        "domain" in c && c.domain && `Domain=${c.domain}`,
        "secure" in c && c.secure && "Secure",
        "httpOnly" in c && c.httpOnly && "HttpOnly",
        "sameSite" in c && c.sameSite && `SameSite=${c.sameSite}`,
        "partitioned" in c && c.partitioned && "Partitioned",
        "priority" in c && c.priority && `Priority=${c.priority}`
      ].filter(Boolean);
      const stringified = `${c.name}=${encodeURIComponent((_a = c.value) != null ? _a : "")}`;
      return attrs.length === 0 ? stringified : `${stringified}; ${attrs.join("; ")}`;
    }
    function parseCookie(cookie) {
      const map = /* @__PURE__ */ new Map();
      for (const pair of cookie.split(/; */)) {
        if (!pair)
          continue;
        const splitAt = pair.indexOf("=");
        if (splitAt === -1) {
          map.set(pair, "true");
          continue;
        }
        const [key, value] = [pair.slice(0, splitAt), pair.slice(splitAt + 1)];
        try {
          map.set(key, decodeURIComponent(value != null ? value : "true"));
        } catch {
        }
      }
      return map;
    }
    function parseSetCookie(setCookie) {
      if (!setCookie) {
        return void 0;
      }
      const [[name, value], ...attributes] = parseCookie(setCookie);
      const {
        domain,
        expires,
        httponly,
        maxage,
        path,
        samesite,
        secure,
        partitioned,
        priority
      } = Object.fromEntries(
        attributes.map(([key, value2]) => [
          key.toLowerCase().replace(/-/g, ""),
          value2
        ])
      );
      const cookie = {
        name,
        value: decodeURIComponent(value),
        domain,
        ...expires && { expires: new Date(expires) },
        ...httponly && { httpOnly: true },
        ...typeof maxage === "string" && { maxAge: Number(maxage) },
        path,
        ...samesite && { sameSite: parseSameSite(samesite) },
        ...secure && { secure: true },
        ...priority && { priority: parsePriority(priority) },
        ...partitioned && { partitioned: true }
      };
      return compact(cookie);
    }
    function compact(t) {
      const newT = {};
      for (const key in t) {
        if (t[key]) {
          newT[key] = t[key];
        }
      }
      return newT;
    }
    var SAME_SITE = ["strict", "lax", "none"];
    function parseSameSite(string) {
      string = string.toLowerCase();
      return SAME_SITE.includes(string) ? string : void 0;
    }
    var PRIORITY = ["low", "medium", "high"];
    function parsePriority(string) {
      string = string.toLowerCase();
      return PRIORITY.includes(string) ? string : void 0;
    }
    function splitCookiesString(cookiesString) {
      if (!cookiesString)
        return [];
      var cookiesStrings = [];
      var pos = 0;
      var start;
      var ch;
      var lastComma;
      var nextStart;
      var cookiesSeparatorFound;
      function skipWhitespace() {
        while (pos < cookiesString.length && /\s/.test(cookiesString.charAt(pos))) {
          pos += 1;
        }
        return pos < cookiesString.length;
      }
      function notSpecialChar() {
        ch = cookiesString.charAt(pos);
        return ch !== "=" && ch !== ";" && ch !== ",";
      }
      while (pos < cookiesString.length) {
        start = pos;
        cookiesSeparatorFound = false;
        while (skipWhitespace()) {
          ch = cookiesString.charAt(pos);
          if (ch === ",") {
            lastComma = pos;
            pos += 1;
            skipWhitespace();
            nextStart = pos;
            while (pos < cookiesString.length && notSpecialChar()) {
              pos += 1;
            }
            if (pos < cookiesString.length && cookiesString.charAt(pos) === "=") {
              cookiesSeparatorFound = true;
              pos = nextStart;
              cookiesStrings.push(cookiesString.substring(start, lastComma));
              start = pos;
            } else {
              pos = lastComma + 1;
            }
          } else {
            pos += 1;
          }
        }
        if (!cookiesSeparatorFound || pos >= cookiesString.length) {
          cookiesStrings.push(cookiesString.substring(start, cookiesString.length));
        }
      }
      return cookiesStrings;
    }
    var RequestCookies = class {
      constructor(requestHeaders) {
        this._parsed = /* @__PURE__ */ new Map();
        this._headers = requestHeaders;
        const header = requestHeaders.get("cookie");
        if (header) {
          const parsed = parseCookie(header);
          for (const [name, value] of parsed) {
            this._parsed.set(name, { name, value });
          }
        }
      }
      [Symbol.iterator]() {
        return this._parsed[Symbol.iterator]();
      }
      /**
       * The amount of cookies received from the client
       */
      get size() {
        return this._parsed.size;
      }
      get(...args) {
        const name = typeof args[0] === "string" ? args[0] : args[0].name;
        return this._parsed.get(name);
      }
      getAll(...args) {
        var _a;
        const all = Array.from(this._parsed);
        if (!args.length) {
          return all.map(([_, value]) => value);
        }
        const name = typeof args[0] === "string" ? args[0] : (_a = args[0]) == null ? void 0 : _a.name;
        return all.filter(([n]) => n === name).map(([_, value]) => value);
      }
      has(name) {
        return this._parsed.has(name);
      }
      set(...args) {
        const [name, value] = args.length === 1 ? [args[0].name, args[0].value] : args;
        const map = this._parsed;
        map.set(name, { name, value });
        this._headers.set(
          "cookie",
          Array.from(map).map(([_, value2]) => stringifyCookie(value2)).join("; ")
        );
        return this;
      }
      /**
       * Delete the cookies matching the passed name or names in the request.
       */
      delete(names) {
        const map = this._parsed;
        const result = !Array.isArray(names) ? map.delete(names) : names.map((name) => map.delete(name));
        this._headers.set(
          "cookie",
          Array.from(map).map(([_, value]) => stringifyCookie(value)).join("; ")
        );
        return result;
      }
      /**
       * Delete all the cookies in the cookies in the request.
       */
      clear() {
        this.delete(Array.from(this._parsed.keys()));
        return this;
      }
      /**
       * Format the cookies in the request as a string for logging
       */
      [/* @__PURE__ */ Symbol.for("edge-runtime.inspect.custom")]() {
        return `RequestCookies ${JSON.stringify(Object.fromEntries(this._parsed))}`;
      }
      toString() {
        return [...this._parsed.values()].map((v) => `${v.name}=${encodeURIComponent(v.value)}`).join("; ");
      }
    };
    var ResponseCookies = class {
      constructor(responseHeaders) {
        this._parsed = /* @__PURE__ */ new Map();
        var _a, _b, _c;
        this._headers = responseHeaders;
        const setCookie = (_c = (_b = (_a = responseHeaders.getSetCookie) == null ? void 0 : _a.call(responseHeaders)) != null ? _b : responseHeaders.get("set-cookie")) != null ? _c : [];
        const cookieStrings = Array.isArray(setCookie) ? setCookie : splitCookiesString(setCookie);
        for (const cookieString of cookieStrings) {
          const parsed = parseSetCookie(cookieString);
          if (parsed)
            this._parsed.set(parsed.name, parsed);
        }
      }
      /**
       * {@link https://wicg.github.io/cookie-store/#CookieStore-get CookieStore#get} without the Promise.
       */
      get(...args) {
        const key = typeof args[0] === "string" ? args[0] : args[0].name;
        return this._parsed.get(key);
      }
      /**
       * {@link https://wicg.github.io/cookie-store/#CookieStore-getAll CookieStore#getAll} without the Promise.
       */
      getAll(...args) {
        var _a;
        const all = Array.from(this._parsed.values());
        if (!args.length) {
          return all;
        }
        const key = typeof args[0] === "string" ? args[0] : (_a = args[0]) == null ? void 0 : _a.name;
        return all.filter((c) => c.name === key);
      }
      has(name) {
        return this._parsed.has(name);
      }
      /**
       * {@link https://wicg.github.io/cookie-store/#CookieStore-set CookieStore#set} without the Promise.
       */
      set(...args) {
        const [name, value, cookie] = args.length === 1 ? [args[0].name, args[0].value, args[0]] : args;
        const map = this._parsed;
        map.set(name, normalizeCookie({ name, value, ...cookie }));
        replace(map, this._headers);
        return this;
      }
      /**
       * {@link https://wicg.github.io/cookie-store/#CookieStore-delete CookieStore#delete} without the Promise.
       */
      delete(...args) {
        const [name, options] = typeof args[0] === "string" ? [args[0]] : [args[0].name, args[0]];
        return this.set({ ...options, name, value: "", expires: /* @__PURE__ */ new Date(0) });
      }
      [/* @__PURE__ */ Symbol.for("edge-runtime.inspect.custom")]() {
        return `ResponseCookies ${JSON.stringify(Object.fromEntries(this._parsed))}`;
      }
      toString() {
        return [...this._parsed.values()].map(stringifyCookie).join("; ");
      }
    };
    function replace(bag, headers) {
      headers.delete("set-cookie");
      for (const [, value] of bag) {
        const serialized = stringifyCookie(value);
        headers.append("set-cookie", serialized);
      }
    }
    function normalizeCookie(cookie = { name: "", value: "" }) {
      if (typeof cookie.expires === "number") {
        cookie.expires = new Date(cookie.expires);
      }
      if (cookie.maxAge) {
        cookie.expires = new Date(Date.now() + cookie.maxAge * 1e3);
      }
      if (cookie.path === null || cookie.path === void 0) {
        cookie.path = "/";
      }
      return cookie;
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/web/spec-extension/cookies.js
var require_cookies2 = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/web/spec-extension/cookies.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      RequestCookies: function() {
        return _cookies.RequestCookies;
      },
      ResponseCookies: function() {
        return _cookies.ResponseCookies;
      },
      stringifyCookie: function() {
        return _cookies.stringifyCookie;
      }
    });
    var _cookies = require_cookies();
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/web/spec-extension/adapters/reflect.js
var require_reflect = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/web/spec-extension/adapters/reflect.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "ReflectAdapter", {
      enumerable: true,
      get: function() {
        return ReflectAdapter;
      }
    });
    var ReflectAdapter = class {
      static get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === "function") {
          return value.bind(target);
        }
        return value;
      }
      static set(target, prop, value, receiver) {
        return Reflect.set(target, prop, value, receiver);
      }
      static has(target, prop) {
        return Reflect.has(target, prop);
      }
      static deleteProperty(target, prop) {
        return Reflect.deleteProperty(target, prop);
      }
    };
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/async-local-storage.js
var require_async_local_storage = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/async-local-storage.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      bindSnapshot: function() {
        return bindSnapshot;
      },
      createAsyncLocalStorage: function() {
        return createAsyncLocalStorage;
      },
      createSnapshot: function() {
        return createSnapshot;
      }
    });
    var sharedAsyncLocalStorageNotAvailableError = Object.defineProperty(new Error("Invariant: AsyncLocalStorage accessed in runtime where it is not available"), "__NEXT_ERROR_CODE", {
      value: "E504",
      enumerable: false,
      configurable: true
    });
    var FakeAsyncLocalStorage = class {
      disable() {
        throw sharedAsyncLocalStorageNotAvailableError;
      }
      getStore() {
        return void 0;
      }
      run() {
        throw sharedAsyncLocalStorageNotAvailableError;
      }
      exit() {
        throw sharedAsyncLocalStorageNotAvailableError;
      }
      enterWith() {
        throw sharedAsyncLocalStorageNotAvailableError;
      }
      static bind(fn) {
        return fn;
      }
    };
    var maybeGlobalAsyncLocalStorage = typeof globalThis !== "undefined" && globalThis.AsyncLocalStorage;
    function createAsyncLocalStorage() {
      if (maybeGlobalAsyncLocalStorage) {
        return new maybeGlobalAsyncLocalStorage();
      }
      return new FakeAsyncLocalStorage();
    }
    function bindSnapshot(fn) {
      if (maybeGlobalAsyncLocalStorage) {
        return maybeGlobalAsyncLocalStorage.bind(fn);
      }
      return FakeAsyncLocalStorage.bind(fn);
    }
    function createSnapshot() {
      if (maybeGlobalAsyncLocalStorage) {
        return maybeGlobalAsyncLocalStorage.snapshot();
      }
      return function(fn, ...args) {
        return fn(...args);
      };
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/work-async-storage-instance.js
var require_work_async_storage_instance = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/work-async-storage-instance.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "workAsyncStorageInstance", {
      enumerable: true,
      get: function() {
        return workAsyncStorageInstance;
      }
    });
    var _asynclocalstorage = require_async_local_storage();
    var workAsyncStorageInstance = (0, _asynclocalstorage.createAsyncLocalStorage)();
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/work-async-storage.external.js
var require_work_async_storage_external = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/work-async-storage.external.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "workAsyncStorage", {
      enumerable: true,
      get: function() {
        return _workasyncstorageinstance.workAsyncStorageInstance;
      }
    });
    var _workasyncstorageinstance = require_work_async_storage_instance();
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/web/spec-extension/adapters/request-cookies.js
var require_request_cookies = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/web/spec-extension/adapters/request-cookies.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      MutableRequestCookiesAdapter: function() {
        return MutableRequestCookiesAdapter;
      },
      ReadonlyRequestCookiesError: function() {
        return ReadonlyRequestCookiesError;
      },
      RequestCookiesAdapter: function() {
        return RequestCookiesAdapter;
      },
      appendMutableCookies: function() {
        return appendMutableCookies;
      },
      areCookiesMutableInCurrentPhase: function() {
        return areCookiesMutableInCurrentPhase;
      },
      createCookiesWithMutableAccessCheck: function() {
        return createCookiesWithMutableAccessCheck;
      },
      getModifiedCookieValues: function() {
        return getModifiedCookieValues;
      },
      responseCookiesToRequestCookies: function() {
        return responseCookiesToRequestCookies;
      }
    });
    var _cookies = require_cookies2();
    var _reflect = require_reflect();
    var _workasyncstorageexternal = require_work_async_storage_external();
    var ReadonlyRequestCookiesError = class _ReadonlyRequestCookiesError extends Error {
      constructor() {
        super("Cookies can only be modified in a Server Action or Route Handler. Read more: https://nextjs.org/docs/app/api-reference/functions/cookies#options");
      }
      static callable() {
        throw new _ReadonlyRequestCookiesError();
      }
    };
    var RequestCookiesAdapter = class {
      static seal(cookies2) {
        return new Proxy(cookies2, {
          get(target, prop, receiver) {
            switch (prop) {
              case "clear":
              case "delete":
              case "set":
                return ReadonlyRequestCookiesError.callable;
              default:
                return _reflect.ReflectAdapter.get(target, prop, receiver);
            }
          }
        });
      }
    };
    var SYMBOL_MODIFY_COOKIE_VALUES = /* @__PURE__ */ Symbol.for("next.mutated.cookies");
    function getModifiedCookieValues(cookies2) {
      const modified = cookies2[SYMBOL_MODIFY_COOKIE_VALUES];
      if (!modified || !Array.isArray(modified) || modified.length === 0) {
        return [];
      }
      return modified;
    }
    function appendMutableCookies(headers, mutableCookies) {
      const modifiedCookieValues = getModifiedCookieValues(mutableCookies);
      if (modifiedCookieValues.length === 0) {
        return false;
      }
      const resCookies = new _cookies.ResponseCookies(headers);
      const returnedCookies = resCookies.getAll();
      for (const cookie of modifiedCookieValues) {
        resCookies.set(cookie);
      }
      for (const cookie of returnedCookies) {
        resCookies.set(cookie);
      }
      return true;
    }
    var MutableRequestCookiesAdapter = class {
      static wrap(cookies2, onUpdateCookies) {
        const responseCookies = new _cookies.ResponseCookies(new Headers());
        for (const cookie of cookies2.getAll()) {
          responseCookies.set(cookie);
        }
        let modifiedValues = [];
        const modifiedCookies = /* @__PURE__ */ new Set();
        const updateResponseCookies = () => {
          const workStore = _workasyncstorageexternal.workAsyncStorage.getStore();
          if (workStore) {
            workStore.pathWasRevalidated = true;
          }
          const allCookies = responseCookies.getAll();
          modifiedValues = allCookies.filter((c) => modifiedCookies.has(c.name));
          if (onUpdateCookies) {
            const serializedCookies = [];
            for (const cookie of modifiedValues) {
              const tempCookies = new _cookies.ResponseCookies(new Headers());
              tempCookies.set(cookie);
              serializedCookies.push(tempCookies.toString());
            }
            onUpdateCookies(serializedCookies);
          }
        };
        const wrappedCookies = new Proxy(responseCookies, {
          get(target, prop, receiver) {
            switch (prop) {
              // A special symbol to get the modified cookie values
              case SYMBOL_MODIFY_COOKIE_VALUES:
                return modifiedValues;
              // TODO: Throw error if trying to set a cookie after the response
              // headers have been set.
              case "delete":
                return function(...args) {
                  modifiedCookies.add(typeof args[0] === "string" ? args[0] : args[0].name);
                  try {
                    target.delete(...args);
                    return wrappedCookies;
                  } finally {
                    updateResponseCookies();
                  }
                };
              case "set":
                return function(...args) {
                  modifiedCookies.add(typeof args[0] === "string" ? args[0] : args[0].name);
                  try {
                    target.set(...args);
                    return wrappedCookies;
                  } finally {
                    updateResponseCookies();
                  }
                };
              default:
                return _reflect.ReflectAdapter.get(target, prop, receiver);
            }
          }
        });
        return wrappedCookies;
      }
    };
    function createCookiesWithMutableAccessCheck(requestStore) {
      const wrappedCookies = new Proxy(requestStore.mutableCookies, {
        get(target, prop, receiver) {
          switch (prop) {
            case "delete":
              return function(...args) {
                ensureCookiesAreStillMutable(requestStore, "cookies().delete");
                target.delete(...args);
                return wrappedCookies;
              };
            case "set":
              return function(...args) {
                ensureCookiesAreStillMutable(requestStore, "cookies().set");
                target.set(...args);
                return wrappedCookies;
              };
            default:
              return _reflect.ReflectAdapter.get(target, prop, receiver);
          }
        }
      });
      return wrappedCookies;
    }
    function areCookiesMutableInCurrentPhase(requestStore) {
      return requestStore.phase === "action";
    }
    function ensureCookiesAreStillMutable(requestStore, _callingExpression) {
      if (!areCookiesMutableInCurrentPhase(requestStore)) {
        throw new ReadonlyRequestCookiesError();
      }
    }
    function responseCookiesToRequestCookies(responseCookies) {
      const requestCookies = new _cookies.RequestCookies(new Headers());
      for (const cookie of responseCookies.getAll()) {
        requestCookies.set(cookie);
      }
      return requestCookies;
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/work-unit-async-storage-instance.js
var require_work_unit_async_storage_instance = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/work-unit-async-storage-instance.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "workUnitAsyncStorageInstance", {
      enumerable: true,
      get: function() {
        return workUnitAsyncStorageInstance;
      }
    });
    var _asynclocalstorage = require_async_local_storage();
    var workUnitAsyncStorageInstance = (0, _asynclocalstorage.createAsyncLocalStorage)();
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/client/components/app-router-headers.js
var require_app_router_headers = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/client/components/app-router-headers.js"(exports2, module2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      ACTION_HEADER: function() {
        return ACTION_HEADER;
      },
      FLIGHT_HEADERS: function() {
        return FLIGHT_HEADERS;
      },
      NEXT_ACTION_NOT_FOUND_HEADER: function() {
        return NEXT_ACTION_NOT_FOUND_HEADER;
      },
      NEXT_DID_POSTPONE_HEADER: function() {
        return NEXT_DID_POSTPONE_HEADER;
      },
      NEXT_HMR_REFRESH_HASH_COOKIE: function() {
        return NEXT_HMR_REFRESH_HASH_COOKIE;
      },
      NEXT_HMR_REFRESH_HEADER: function() {
        return NEXT_HMR_REFRESH_HEADER;
      },
      NEXT_IS_PRERENDER_HEADER: function() {
        return NEXT_IS_PRERENDER_HEADER;
      },
      NEXT_REWRITTEN_PATH_HEADER: function() {
        return NEXT_REWRITTEN_PATH_HEADER;
      },
      NEXT_REWRITTEN_QUERY_HEADER: function() {
        return NEXT_REWRITTEN_QUERY_HEADER;
      },
      NEXT_ROUTER_PREFETCH_HEADER: function() {
        return NEXT_ROUTER_PREFETCH_HEADER;
      },
      NEXT_ROUTER_SEGMENT_PREFETCH_HEADER: function() {
        return NEXT_ROUTER_SEGMENT_PREFETCH_HEADER;
      },
      NEXT_ROUTER_STALE_TIME_HEADER: function() {
        return NEXT_ROUTER_STALE_TIME_HEADER;
      },
      NEXT_ROUTER_STATE_TREE_HEADER: function() {
        return NEXT_ROUTER_STATE_TREE_HEADER;
      },
      NEXT_RSC_UNION_QUERY: function() {
        return NEXT_RSC_UNION_QUERY;
      },
      NEXT_URL: function() {
        return NEXT_URL;
      },
      RSC_CONTENT_TYPE_HEADER: function() {
        return RSC_CONTENT_TYPE_HEADER;
      },
      RSC_HEADER: function() {
        return RSC_HEADER;
      }
    });
    var RSC_HEADER = "rsc";
    var ACTION_HEADER = "next-action";
    var NEXT_ROUTER_STATE_TREE_HEADER = "next-router-state-tree";
    var NEXT_ROUTER_PREFETCH_HEADER = "next-router-prefetch";
    var NEXT_ROUTER_SEGMENT_PREFETCH_HEADER = "next-router-segment-prefetch";
    var NEXT_HMR_REFRESH_HEADER = "next-hmr-refresh";
    var NEXT_HMR_REFRESH_HASH_COOKIE = "__next_hmr_refresh_hash__";
    var NEXT_URL = "next-url";
    var RSC_CONTENT_TYPE_HEADER = "text/x-component";
    var FLIGHT_HEADERS = [
      RSC_HEADER,
      NEXT_ROUTER_STATE_TREE_HEADER,
      NEXT_ROUTER_PREFETCH_HEADER,
      NEXT_HMR_REFRESH_HEADER,
      NEXT_ROUTER_SEGMENT_PREFETCH_HEADER
    ];
    var NEXT_RSC_UNION_QUERY = "_rsc";
    var NEXT_ROUTER_STALE_TIME_HEADER = "x-nextjs-stale-time";
    var NEXT_DID_POSTPONE_HEADER = "x-nextjs-postponed";
    var NEXT_REWRITTEN_PATH_HEADER = "x-nextjs-rewritten-path";
    var NEXT_REWRITTEN_QUERY_HEADER = "x-nextjs-rewritten-query";
    var NEXT_IS_PRERENDER_HEADER = "x-nextjs-prerender";
    var NEXT_ACTION_NOT_FOUND_HEADER = "x-nextjs-action-not-found";
    if ((typeof exports2.default === "function" || typeof exports2.default === "object" && exports2.default !== null) && typeof exports2.default.__esModule === "undefined") {
      Object.defineProperty(exports2.default, "__esModule", { value: true });
      Object.assign(exports2.default, exports2);
      module2.exports = exports2.default;
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/shared/lib/invariant-error.js
var require_invariant_error = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/shared/lib/invariant-error.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "InvariantError", {
      enumerable: true,
      get: function() {
        return InvariantError;
      }
    });
    var InvariantError = class extends Error {
      constructor(message, options) {
        super("Invariant: " + (message.endsWith(".") ? message : message + ".") + " This is a bug in Next.js.", options);
        this.name = "InvariantError";
      }
    };
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/work-unit-async-storage.external.js
var require_work_unit_async_storage_external = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/work-unit-async-storage.external.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      getCacheSignal: function() {
        return getCacheSignal;
      },
      getDraftModeProviderForCacheScope: function() {
        return getDraftModeProviderForCacheScope;
      },
      getHmrRefreshHash: function() {
        return getHmrRefreshHash;
      },
      getPrerenderResumeDataCache: function() {
        return getPrerenderResumeDataCache;
      },
      getRenderResumeDataCache: function() {
        return getRenderResumeDataCache;
      },
      getRuntimeStagePromise: function() {
        return getRuntimeStagePromise;
      },
      getServerComponentsHmrCache: function() {
        return getServerComponentsHmrCache;
      },
      isHmrRefresh: function() {
        return isHmrRefresh;
      },
      throwForMissingRequestStore: function() {
        return throwForMissingRequestStore;
      },
      throwInvariantForMissingStore: function() {
        return throwInvariantForMissingStore;
      },
      workUnitAsyncStorage: function() {
        return _workunitasyncstorageinstance.workUnitAsyncStorageInstance;
      }
    });
    var _workunitasyncstorageinstance = require_work_unit_async_storage_instance();
    var _approuterheaders = require_app_router_headers();
    var _invarianterror = require_invariant_error();
    function throwForMissingRequestStore(callingExpression) {
      throw Object.defineProperty(new Error(`\`${callingExpression}\` was called outside a request scope. Read more: https://nextjs.org/docs/messages/next-dynamic-api-wrong-context`), "__NEXT_ERROR_CODE", {
        value: "E251",
        enumerable: false,
        configurable: true
      });
    }
    function throwInvariantForMissingStore() {
      throw Object.defineProperty(new _invarianterror.InvariantError("Expected workUnitAsyncStorage to have a store."), "__NEXT_ERROR_CODE", {
        value: "E696",
        enumerable: false,
        configurable: true
      });
    }
    function getPrerenderResumeDataCache(workUnitStore) {
      switch (workUnitStore.type) {
        case "prerender":
        case "prerender-runtime":
        case "prerender-ppr":
          return workUnitStore.prerenderResumeDataCache;
        case "prerender-client":
          return workUnitStore.prerenderResumeDataCache;
        case "prerender-legacy":
        case "request":
        case "cache":
        case "private-cache":
        case "unstable-cache":
          return null;
        default:
          return workUnitStore;
      }
    }
    function getRenderResumeDataCache(workUnitStore) {
      switch (workUnitStore.type) {
        case "request":
          return workUnitStore.renderResumeDataCache;
        case "prerender":
        case "prerender-runtime":
        case "prerender-client":
          if (workUnitStore.renderResumeDataCache) {
            return workUnitStore.renderResumeDataCache;
          }
        // fallthrough
        case "prerender-ppr":
          return workUnitStore.prerenderResumeDataCache;
        case "cache":
        case "private-cache":
        case "unstable-cache":
        case "prerender-legacy":
          return null;
        default:
          return workUnitStore;
      }
    }
    function getHmrRefreshHash(workStore, workUnitStore) {
      if (workStore.dev) {
        switch (workUnitStore.type) {
          case "cache":
          case "private-cache":
          case "prerender":
          case "prerender-runtime":
            return workUnitStore.hmrRefreshHash;
          case "request":
            var _workUnitStore_cookies_get;
            return (_workUnitStore_cookies_get = workUnitStore.cookies.get(_approuterheaders.NEXT_HMR_REFRESH_HASH_COOKIE)) == null ? void 0 : _workUnitStore_cookies_get.value;
          case "prerender-client":
          case "prerender-ppr":
          case "prerender-legacy":
          case "unstable-cache":
            break;
          default:
            workUnitStore;
        }
      }
      return void 0;
    }
    function isHmrRefresh(workStore, workUnitStore) {
      if (workStore.dev) {
        switch (workUnitStore.type) {
          case "cache":
          case "private-cache":
          case "request":
            return workUnitStore.isHmrRefresh ?? false;
          case "prerender":
          case "prerender-client":
          case "prerender-runtime":
          case "prerender-ppr":
          case "prerender-legacy":
          case "unstable-cache":
            break;
          default:
            workUnitStore;
        }
      }
      return false;
    }
    function getServerComponentsHmrCache(workStore, workUnitStore) {
      if (workStore.dev) {
        switch (workUnitStore.type) {
          case "cache":
          case "private-cache":
          case "request":
            return workUnitStore.serverComponentsHmrCache;
          case "prerender":
          case "prerender-client":
          case "prerender-runtime":
          case "prerender-ppr":
          case "prerender-legacy":
          case "unstable-cache":
            break;
          default:
            workUnitStore;
        }
      }
      return void 0;
    }
    function getDraftModeProviderForCacheScope(workStore, workUnitStore) {
      if (workStore.isDraftMode) {
        switch (workUnitStore.type) {
          case "cache":
          case "private-cache":
          case "unstable-cache":
          case "prerender-runtime":
          case "request":
            return workUnitStore.draftMode;
          case "prerender":
          case "prerender-client":
          case "prerender-ppr":
          case "prerender-legacy":
            break;
          default:
            workUnitStore;
        }
      }
      return void 0;
    }
    function getCacheSignal(workUnitStore) {
      switch (workUnitStore.type) {
        case "prerender":
        case "prerender-client":
        case "prerender-runtime":
          return workUnitStore.cacheSignal;
        case "prerender-ppr":
        case "prerender-legacy":
        case "request":
        case "cache":
        case "private-cache":
        case "unstable-cache":
          return null;
        default:
          return workUnitStore;
      }
    }
    function getRuntimeStagePromise(workUnitStore) {
      switch (workUnitStore.type) {
        case "prerender-runtime":
        case "private-cache":
          return workUnitStore.runtimeStagePromise;
        case "prerender":
        case "prerender-client":
        case "prerender-ppr":
        case "prerender-legacy":
        case "request":
        case "cache":
        case "unstable-cache":
          return null;
        default:
          return workUnitStore;
      }
    }
  }
});

// node_modules/.pnpm/react@19.3.0/node_modules/react/cjs/react.production.js
var require_react_production = __commonJS({
  "node_modules/.pnpm/react@19.3.0/node_modules/react/cjs/react.production.js"(exports2) {
    "use strict";
    var REACT_ELEMENT_TYPE = /* @__PURE__ */ Symbol.for("react.transitional.element");
    var REACT_PORTAL_TYPE = /* @__PURE__ */ Symbol.for("react.portal");
    var REACT_FRAGMENT_TYPE = /* @__PURE__ */ Symbol.for("react.fragment");
    var REACT_STRICT_MODE_TYPE = /* @__PURE__ */ Symbol.for("react.strict_mode");
    var REACT_PROFILER_TYPE = /* @__PURE__ */ Symbol.for("react.profiler");
    var REACT_CONSUMER_TYPE = /* @__PURE__ */ Symbol.for("react.consumer");
    var REACT_CONTEXT_TYPE = /* @__PURE__ */ Symbol.for("react.context");
    var REACT_FORWARD_REF_TYPE = /* @__PURE__ */ Symbol.for("react.forward_ref");
    var REACT_SUSPENSE_TYPE = /* @__PURE__ */ Symbol.for("react.suspense");
    var REACT_MEMO_TYPE = /* @__PURE__ */ Symbol.for("react.memo");
    var REACT_LAZY_TYPE = /* @__PURE__ */ Symbol.for("react.lazy");
    var REACT_ACTIVITY_TYPE = /* @__PURE__ */ Symbol.for("react.activity");
    var REACT_VIEW_TRANSITION_TYPE = /* @__PURE__ */ Symbol.for("react.view_transition");
    var MAYBE_ITERATOR_SYMBOL = Symbol.iterator;
    function getIteratorFn(maybeIterable) {
      if (null === maybeIterable || "object" !== typeof maybeIterable) return null;
      maybeIterable = MAYBE_ITERATOR_SYMBOL && maybeIterable[MAYBE_ITERATOR_SYMBOL] || maybeIterable["@@iterator"];
      return "function" === typeof maybeIterable ? maybeIterable : null;
    }
    var ReactNoopUpdateQueue = {
      isMounted: function() {
        return false;
      },
      enqueueForceUpdate: function() {
      },
      enqueueReplaceState: function() {
      },
      enqueueSetState: function() {
      }
    };
    var assign = Object.assign;
    var emptyObject = {};
    function Component(props, context, updater) {
      this.props = props;
      this.context = context;
      this.refs = emptyObject;
      this.updater = updater || ReactNoopUpdateQueue;
    }
    Component.prototype.isReactComponent = {};
    Component.prototype.setState = function(partialState, callback) {
      if ("object" !== typeof partialState && "function" !== typeof partialState && null != partialState)
        throw Error(
          "takes an object of state variables to update or a function which returns an object of state variables."
        );
      this.updater.enqueueSetState(this, partialState, callback, "setState");
    };
    Component.prototype.forceUpdate = function(callback) {
      this.updater.enqueueForceUpdate(this, callback, "forceUpdate");
    };
    function ComponentDummy() {
    }
    ComponentDummy.prototype = Component.prototype;
    function PureComponent(props, context, updater) {
      this.props = props;
      this.context = context;
      this.refs = emptyObject;
      this.updater = updater || ReactNoopUpdateQueue;
    }
    var pureComponentPrototype = PureComponent.prototype = new ComponentDummy();
    pureComponentPrototype.constructor = PureComponent;
    assign(pureComponentPrototype, Component.prototype);
    pureComponentPrototype.isPureReactComponent = true;
    var isArrayImpl = Array.isArray;
    function noop() {
    }
    var ReactSharedInternals = { H: null, A: null, T: null, S: null };
    var hasOwnProperty = Object.prototype.hasOwnProperty;
    function ReactElement(type, key, props) {
      var refProp = props.ref;
      return {
        $$typeof: REACT_ELEMENT_TYPE,
        type,
        key,
        ref: void 0 !== refProp ? refProp : null,
        props
      };
    }
    function cloneAndReplaceKey(oldElement, newKey) {
      return ReactElement(oldElement.type, newKey, oldElement.props);
    }
    function isValidElement(object) {
      return "object" === typeof object && null !== object && object.$$typeof === REACT_ELEMENT_TYPE;
    }
    function escape(key) {
      var escaperLookup = { "=": "=0", ":": "=2" };
      return "$" + key.replace(/[=:]/g, function(match) {
        return escaperLookup[match];
      });
    }
    var userProvidedKeyEscapeRegex = /\/+/g;
    function getElementKey(element, index) {
      return "object" === typeof element && null !== element && null != element.key ? escape("" + element.key) : index.toString(36);
    }
    function resolveThenable(thenable) {
      switch (thenable.status) {
        case "fulfilled":
          return thenable.value;
        case "rejected":
          throw thenable.reason;
        default:
          switch ("string" === typeof thenable.status ? thenable.then(noop, noop) : (thenable.status = "pending", thenable.then(
            function(fulfilledValue) {
              "pending" === thenable.status && (thenable.status = "fulfilled", thenable.value = fulfilledValue);
            },
            function(error) {
              "pending" === thenable.status && (thenable.status = "rejected", thenable.reason = error);
            }
          )), thenable.status) {
            case "fulfilled":
              return thenable.value;
            case "rejected":
              throw thenable.reason;
          }
      }
      throw thenable;
    }
    function mapIntoArray(children, array, escapedPrefix, nameSoFar, callback) {
      var type = typeof children;
      if ("undefined" === type || "boolean" === type) children = null;
      var invokeCallback = false;
      if (null === children) invokeCallback = true;
      else
        switch (type) {
          case "bigint":
          case "string":
          case "number":
            invokeCallback = true;
            break;
          case "object":
            switch (children.$$typeof) {
              case REACT_ELEMENT_TYPE:
              case REACT_PORTAL_TYPE:
                invokeCallback = true;
                break;
              case REACT_LAZY_TYPE:
                return invokeCallback = children._init, mapIntoArray(
                  invokeCallback(children._payload),
                  array,
                  escapedPrefix,
                  nameSoFar,
                  callback
                );
            }
        }
      if (invokeCallback)
        return callback = callback(children), invokeCallback = "" === nameSoFar ? "." + getElementKey(children, 0) : nameSoFar, isArrayImpl(callback) ? (escapedPrefix = "", null != invokeCallback && (escapedPrefix = invokeCallback.replace(userProvidedKeyEscapeRegex, "$&/") + "/"), mapIntoArray(callback, array, escapedPrefix, "", function(c) {
          return c;
        })) : null != callback && (isValidElement(callback) && (callback = cloneAndReplaceKey(
          callback,
          escapedPrefix + (null == callback.key || children && children.key === callback.key ? "" : ("" + callback.key).replace(
            userProvidedKeyEscapeRegex,
            "$&/"
          ) + "/") + invokeCallback
        )), array.push(callback)), 1;
      invokeCallback = 0;
      var nextNamePrefix = "" === nameSoFar ? "." : nameSoFar + ":";
      if (isArrayImpl(children))
        for (var i = 0; i < children.length; i++)
          nameSoFar = children[i], type = nextNamePrefix + getElementKey(nameSoFar, i), invokeCallback += mapIntoArray(
            nameSoFar,
            array,
            escapedPrefix,
            type,
            callback
          );
      else if (i = getIteratorFn(children), "function" === typeof i)
        for (children = i.call(children), i = 0; !(nameSoFar = children.next()).done; )
          nameSoFar = nameSoFar.value, type = nextNamePrefix + getElementKey(nameSoFar, i++), invokeCallback += mapIntoArray(
            nameSoFar,
            array,
            escapedPrefix,
            type,
            callback
          );
      else if ("object" === type) {
        if ("function" === typeof children.then)
          return mapIntoArray(
            resolveThenable(children),
            array,
            escapedPrefix,
            nameSoFar,
            callback
          );
        array = String(children);
        throw Error(
          "Objects are not valid as a React child (found: " + ("[object Object]" === array ? "object with keys {" + Object.keys(children).join(", ") + "}" : array) + "). If you meant to render a collection of children, use an array instead."
        );
      }
      return invokeCallback;
    }
    function mapChildren(children, func, context) {
      if (null == children) return children;
      var result = [], count = 0;
      mapIntoArray(children, result, "", "", function(child) {
        return func.call(context, child, count++);
      });
      return result;
    }
    function lazyInitializer(payload) {
      if (-1 === payload._status) {
        var ctor = payload._result, thenable = ctor();
        thenable.then(
          function(moduleObject) {
            if (0 === payload._status || -1 === payload._status)
              payload._status = 1, payload._result = moduleObject, void 0 === thenable.status && (thenable.status = "fulfilled", thenable.value = moduleObject);
          },
          function(error) {
            if (0 === payload._status || -1 === payload._status)
              payload._status = 2, payload._result = error, void 0 === thenable.status && (thenable.status = "rejected", thenable.reason = error);
          }
        );
        -1 === payload._status && (payload._status = 0, payload._result = thenable);
      }
      if (1 === payload._status) return payload._result.default;
      throw payload._result;
    }
    var reportGlobalError = "function" === typeof reportError ? reportError : function(error) {
      if ("object" === typeof window && "function" === typeof window.ErrorEvent) {
        var event = new window.ErrorEvent("error", {
          bubbles: true,
          cancelable: true,
          message: "object" === typeof error && null !== error && "string" === typeof error.message ? String(error.message) : String(error),
          error
        });
        if (!window.dispatchEvent(event)) return;
      } else if ("object" === typeof process && "function" === typeof process.emit) {
        process.emit("uncaughtException", error);
        return;
      }
      console.error(error);
    };
    function startTransition(scope) {
      var prevTransition = ReactSharedInternals.T, currentTransition = {};
      currentTransition.types = null !== prevTransition ? prevTransition.types : null;
      ReactSharedInternals.T = currentTransition;
      try {
        var returnValue = scope(), onStartTransitionFinish = ReactSharedInternals.S;
        null !== onStartTransitionFinish && onStartTransitionFinish(currentTransition, returnValue);
        "object" === typeof returnValue && null !== returnValue && "function" === typeof returnValue.then && returnValue.then(noop, reportGlobalError);
      } catch (error) {
        reportGlobalError(error);
      } finally {
        null !== prevTransition && null !== currentTransition.types && (prevTransition.types = currentTransition.types), ReactSharedInternals.T = prevTransition;
      }
    }
    function addTransitionType(type) {
      var transition = ReactSharedInternals.T;
      if (null !== transition) {
        var transitionTypes = transition.types;
        null === transitionTypes ? transition.types = [type] : -1 === transitionTypes.indexOf(type) && transitionTypes.push(type);
      } else startTransition(addTransitionType.bind(null, type));
    }
    var Children = {
      map: mapChildren,
      forEach: function(children, forEachFunc, forEachContext) {
        mapChildren(
          children,
          function() {
            forEachFunc.apply(this, arguments);
          },
          forEachContext
        );
      },
      count: function(children) {
        var n = 0;
        mapChildren(children, function() {
          n++;
        });
        return n;
      },
      toArray: function(children) {
        return mapChildren(children, function(child) {
          return child;
        }) || [];
      },
      only: function(children) {
        if (!isValidElement(children))
          throw Error(
            "React.Children.only expected to receive a single React element child."
          );
        return children;
      }
    };
    exports2.Activity = REACT_ACTIVITY_TYPE;
    exports2.Children = Children;
    exports2.Component = Component;
    exports2.Fragment = REACT_FRAGMENT_TYPE;
    exports2.Profiler = REACT_PROFILER_TYPE;
    exports2.PureComponent = PureComponent;
    exports2.StrictMode = REACT_STRICT_MODE_TYPE;
    exports2.Suspense = REACT_SUSPENSE_TYPE;
    exports2.ViewTransition = REACT_VIEW_TRANSITION_TYPE;
    exports2.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = ReactSharedInternals;
    exports2.__COMPILER_RUNTIME = {
      __proto__: null,
      c: function(size) {
        return ReactSharedInternals.H.useMemoCache(size);
      }
    };
    exports2.addTransitionType = addTransitionType;
    exports2.cache = function(fn) {
      return function() {
        return fn.apply(null, arguments);
      };
    };
    exports2.cacheSignal = function() {
      return null;
    };
    exports2.cloneElement = function(element, config, children) {
      if (null === element || void 0 === element)
        throw Error(
          "The argument must be a React element, but you passed " + element + "."
        );
      var props = assign({}, element.props), key = element.key;
      if (null != config)
        for (propName in void 0 !== config.key && (key = "" + config.key), config)
          !hasOwnProperty.call(config, propName) || "key" === propName || "__self" === propName || "__source" === propName || "ref" === propName && void 0 === config.ref || (props[propName] = config[propName]);
      var propName = arguments.length - 2;
      if (1 === propName) props.children = children;
      else if (1 < propName) {
        for (var childArray = Array(propName), i = 0; i < propName; i++)
          childArray[i] = arguments[i + 2];
        props.children = childArray;
      }
      return ReactElement(element.type, key, props);
    };
    exports2.createContext = function(defaultValue) {
      defaultValue = {
        $$typeof: REACT_CONTEXT_TYPE,
        _currentValue: defaultValue,
        _currentValue2: defaultValue,
        _threadCount: 0,
        Provider: null,
        Consumer: null
      };
      defaultValue.Provider = defaultValue;
      defaultValue.Consumer = {
        $$typeof: REACT_CONSUMER_TYPE,
        _context: defaultValue
      };
      return defaultValue;
    };
    exports2.createElement = function(type, config, children) {
      var propName, props = {}, key = null;
      if (null != config)
        for (propName in void 0 !== config.key && (key = "" + config.key), config)
          hasOwnProperty.call(config, propName) && "key" !== propName && "__self" !== propName && "__source" !== propName && (props[propName] = config[propName]);
      var childrenLength = arguments.length - 2;
      if (1 === childrenLength) props.children = children;
      else if (1 < childrenLength) {
        for (var childArray = Array(childrenLength), i = 0; i < childrenLength; i++)
          childArray[i] = arguments[i + 2];
        props.children = childArray;
      }
      if (type && type.defaultProps)
        for (propName in childrenLength = type.defaultProps, childrenLength)
          void 0 === props[propName] && (props[propName] = childrenLength[propName]);
      return ReactElement(type, key, props);
    };
    exports2.createRef = function() {
      return { current: null };
    };
    exports2.forwardRef = function(render) {
      return { $$typeof: REACT_FORWARD_REF_TYPE, render };
    };
    exports2.isValidElement = isValidElement;
    exports2.lazy = function(ctor) {
      return {
        $$typeof: REACT_LAZY_TYPE,
        _payload: { _status: -1, _result: ctor },
        _init: lazyInitializer
      };
    };
    exports2.memo = function(type, compare) {
      return {
        $$typeof: REACT_MEMO_TYPE,
        type,
        compare: void 0 === compare ? null : compare
      };
    };
    exports2.startTransition = startTransition;
    exports2.unstable_useCacheRefresh = function() {
      return ReactSharedInternals.H.useCacheRefresh();
    };
    exports2.use = function(usable) {
      return ReactSharedInternals.H.use(usable);
    };
    exports2.useActionState = function(action, initialState, permalink) {
      return ReactSharedInternals.H.useActionState(action, initialState, permalink);
    };
    exports2.useCallback = function(callback, deps) {
      return ReactSharedInternals.H.useCallback(callback, deps);
    };
    exports2.useContext = function(Context) {
      return ReactSharedInternals.H.useContext(Context);
    };
    exports2.useDebugValue = function() {
    };
    exports2.useDeferredValue = function(value, initialValue) {
      return ReactSharedInternals.H.useDeferredValue(value, initialValue);
    };
    exports2.useEffect = function(create, deps) {
      return ReactSharedInternals.H.useEffect(create, deps);
    };
    exports2.useEffectEvent = function(callback) {
      return ReactSharedInternals.H.useEffectEvent(callback);
    };
    exports2.useId = function() {
      return ReactSharedInternals.H.useId();
    };
    exports2.useImperativeHandle = function(ref, create, deps) {
      return ReactSharedInternals.H.useImperativeHandle(ref, create, deps);
    };
    exports2.useInsertionEffect = function(create, deps) {
      return ReactSharedInternals.H.useInsertionEffect(create, deps);
    };
    exports2.useLayoutEffect = function(create, deps) {
      return ReactSharedInternals.H.useLayoutEffect(create, deps);
    };
    exports2.useMemo = function(create, deps) {
      return ReactSharedInternals.H.useMemo(create, deps);
    };
    exports2.useOptimistic = function(passthrough, reducer) {
      return ReactSharedInternals.H.useOptimistic(passthrough, reducer);
    };
    exports2.useReducer = function(reducer, initialArg, init) {
      return ReactSharedInternals.H.useReducer(reducer, initialArg, init);
    };
    exports2.useRef = function(initialValue) {
      return ReactSharedInternals.H.useRef(initialValue);
    };
    exports2.useState = function(initialState) {
      return ReactSharedInternals.H.useState(initialState);
    };
    exports2.useSyncExternalStore = function(subscribe, getSnapshot, getServerSnapshot) {
      return ReactSharedInternals.H.useSyncExternalStore(
        subscribe,
        getSnapshot,
        getServerSnapshot
      );
    };
    exports2.useTransition = function() {
      return ReactSharedInternals.H.useTransition();
    };
    exports2.version = "19.3.0";
  }
});

// node_modules/.pnpm/react@19.3.0/node_modules/react/cjs/react.development.js
var require_react_development = __commonJS({
  "node_modules/.pnpm/react@19.3.0/node_modules/react/cjs/react.development.js"(exports2, module2) {
    "use strict";
    "production" !== process.env.NODE_ENV && (function() {
      function defineDeprecationWarning(methodName, info) {
        Object.defineProperty(Component.prototype, methodName, {
          get: function() {
            console.warn(
              "%s(...) is deprecated in plain JavaScript React classes. %s",
              info[0],
              info[1]
            );
          }
        });
      }
      function getIteratorFn(maybeIterable) {
        if (null === maybeIterable || "object" !== typeof maybeIterable)
          return null;
        maybeIterable = MAYBE_ITERATOR_SYMBOL && maybeIterable[MAYBE_ITERATOR_SYMBOL] || maybeIterable["@@iterator"];
        return "function" === typeof maybeIterable ? maybeIterable : null;
      }
      function warnNoop(publicInstance, callerName) {
        publicInstance = (publicInstance = publicInstance.constructor) && (publicInstance.displayName || publicInstance.name) || "ReactClass";
        var warningKey = publicInstance + "." + callerName;
        didWarnStateUpdateForUnmountedComponent[warningKey] || (console.error(
          "Can't call %s on a component that is not yet mounted. This is a no-op, but it might indicate a bug in your application. Instead, assign to `this.state` directly or define a `state = {};` class property with the desired state in the %s component.",
          callerName,
          publicInstance
        ), didWarnStateUpdateForUnmountedComponent[warningKey] = true);
      }
      function Component(props, context, updater) {
        this.props = props;
        this.context = context;
        this.refs = emptyObject;
        this.updater = updater || ReactNoopUpdateQueue;
      }
      function ComponentDummy() {
      }
      function PureComponent(props, context, updater) {
        this.props = props;
        this.context = context;
        this.refs = emptyObject;
        this.updater = updater || ReactNoopUpdateQueue;
      }
      function noop() {
      }
      function testStringCoercion(value) {
        return "" + value;
      }
      function checkKeyStringCoercion(value) {
        try {
          testStringCoercion(value);
          var JSCompiler_inline_result = false;
        } catch (e) {
          JSCompiler_inline_result = true;
        }
        if (JSCompiler_inline_result) {
          JSCompiler_inline_result = console;
          var JSCompiler_temp_const = JSCompiler_inline_result.error;
          var JSCompiler_inline_result$jscomp$0 = "function" === typeof Symbol && Symbol.toStringTag && value[Symbol.toStringTag] || value.constructor.name || "Object";
          JSCompiler_temp_const.call(
            JSCompiler_inline_result,
            "The provided key is an unsupported type %s. This value must be coerced to a string before using it here.",
            JSCompiler_inline_result$jscomp$0
          );
          return testStringCoercion(value);
        }
      }
      function getComponentNameFromType(type) {
        if (null == type) return null;
        if ("function" === typeof type)
          return type.$$typeof === REACT_CLIENT_REFERENCE ? null : type.displayName || type.name || null;
        if ("string" === typeof type) return type;
        switch (type) {
          case REACT_FRAGMENT_TYPE:
            return "Fragment";
          case REACT_PROFILER_TYPE:
            return "Profiler";
          case REACT_STRICT_MODE_TYPE:
            return "StrictMode";
          case REACT_SUSPENSE_TYPE:
            return "Suspense";
          case REACT_SUSPENSE_LIST_TYPE:
            return "SuspenseList";
          case REACT_ACTIVITY_TYPE:
            return "Activity";
          case REACT_VIEW_TRANSITION_TYPE:
            return "ViewTransition";
        }
        if ("object" === typeof type)
          switch ("number" === typeof type.tag && console.error(
            "Received an unexpected object in getComponentNameFromType(). This is likely a bug in React. Please file an issue."
          ), type.$$typeof) {
            case REACT_PORTAL_TYPE:
              return "Portal";
            case REACT_CONTEXT_TYPE:
              return type.displayName || "Context";
            case REACT_CONSUMER_TYPE:
              return (type._context.displayName || "Context") + ".Consumer";
            case REACT_FORWARD_REF_TYPE:
              var innerType = type.render;
              type = type.displayName;
              type || (type = innerType.displayName || innerType.name || "", type = "" !== type ? "ForwardRef(" + type + ")" : "ForwardRef");
              return type;
            case REACT_MEMO_TYPE:
              return innerType = type.displayName || null, null !== innerType ? innerType : getComponentNameFromType(type.type) || "Memo";
            case REACT_LAZY_TYPE:
              innerType = type._payload;
              type = type._init;
              try {
                return getComponentNameFromType(type(innerType));
              } catch (x) {
              }
          }
        return null;
      }
      function getTaskName(type) {
        if (type === REACT_FRAGMENT_TYPE) return "<>";
        if ("object" === typeof type && null !== type && type.$$typeof === REACT_LAZY_TYPE)
          return "<...>";
        try {
          var name = getComponentNameFromType(type);
          return name ? "<" + name + ">" : "<...>";
        } catch (x) {
          return "<...>";
        }
      }
      function getOwner() {
        var dispatcher = ReactSharedInternals.A;
        return null === dispatcher ? null : dispatcher.getOwner();
      }
      function UnknownOwner() {
        return Error("react-stack-top-frame");
      }
      function hasValidKey(config) {
        if (hasOwnProperty.call(config, "key")) {
          var getter = Object.getOwnPropertyDescriptor(config, "key").get;
          if (getter && getter.isReactWarning) return false;
        }
        return void 0 !== config.key;
      }
      function defineKeyPropWarningGetter(props, displayName) {
        function warnAboutAccessingKey() {
          specialPropKeyWarningShown || (specialPropKeyWarningShown = true, console.error(
            "%s: `key` is not a prop. Trying to access it will result in `undefined` being returned. If you need to access the same value within the child component, you should pass it as a different prop. (https://react.dev/link/special-props)",
            displayName
          ));
        }
        warnAboutAccessingKey.isReactWarning = true;
        Object.defineProperty(props, "key", {
          get: warnAboutAccessingKey,
          configurable: true
        });
      }
      function elementRefGetterWithDeprecationWarning() {
        var componentName = getComponentNameFromType(this.type);
        didWarnAboutElementRef[componentName] || (didWarnAboutElementRef[componentName] = true, console.error(
          "Accessing element.ref was removed in React 19. ref is now a regular prop. It will be removed from the JSX Element type in a future release."
        ));
        componentName = this.props.ref;
        return void 0 !== componentName ? componentName : null;
      }
      function ReactElement(type, key, props, owner, debugStack, debugTask) {
        var refProp = props.ref;
        type = {
          $$typeof: REACT_ELEMENT_TYPE,
          type,
          key,
          props,
          _owner: owner
        };
        null !== (void 0 !== refProp ? refProp : null) ? Object.defineProperty(type, "ref", {
          enumerable: false,
          get: elementRefGetterWithDeprecationWarning
        }) : Object.defineProperty(type, "ref", { enumerable: false, value: null });
        type._store = {};
        Object.defineProperty(type._store, "validated", {
          configurable: false,
          enumerable: false,
          writable: true,
          value: 0
        });
        Object.defineProperty(type, "_debugInfo", {
          configurable: false,
          enumerable: false,
          writable: true,
          value: null
        });
        Object.defineProperty(type, "_debugStack", {
          configurable: false,
          enumerable: false,
          writable: true,
          value: debugStack
        });
        Object.defineProperty(type, "_debugTask", {
          configurable: false,
          enumerable: false,
          writable: true,
          value: debugTask
        });
        Object.freeze && (Object.freeze(type.props), Object.freeze(type));
        return type;
      }
      function cloneAndReplaceKey(oldElement, newKey) {
        newKey = ReactElement(
          oldElement.type,
          newKey,
          oldElement.props,
          oldElement._owner,
          oldElement._debugStack,
          oldElement._debugTask
        );
        oldElement._store && (newKey._store.validated = oldElement._store.validated);
        return newKey;
      }
      function validateChildKeys(node) {
        isValidElement(node) ? node._store && (node._store.validated = 1) : "object" === typeof node && null !== node && node.$$typeof === REACT_LAZY_TYPE && ("fulfilled" === node._payload.status ? isValidElement(node._payload.value) && node._payload.value._store && (node._payload.value._store.validated = 1) : node._store && (node._store.validated = 1));
      }
      function isValidElement(object) {
        return "object" === typeof object && null !== object && object.$$typeof === REACT_ELEMENT_TYPE;
      }
      function escape(key) {
        var escaperLookup = { "=": "=0", ":": "=2" };
        return "$" + key.replace(/[=:]/g, function(match) {
          return escaperLookup[match];
        });
      }
      function getElementKey(element, index) {
        return "object" === typeof element && null !== element && null != element.key ? (checkKeyStringCoercion(element.key), escape("" + element.key)) : index.toString(36);
      }
      function resolveThenable(thenable) {
        switch (thenable.status) {
          case "fulfilled":
            return thenable.value;
          case "rejected":
            throw thenable.reason;
          default:
            switch ("string" === typeof thenable.status ? thenable.then(noop, noop) : (thenable.status = "pending", thenable.then(
              function(fulfilledValue) {
                "pending" === thenable.status && (thenable.status = "fulfilled", thenable.value = fulfilledValue);
              },
              function(error) {
                "pending" === thenable.status && (thenable.status = "rejected", thenable.reason = error);
              }
            )), thenable.status) {
              case "fulfilled":
                return thenable.value;
              case "rejected":
                throw thenable.reason;
            }
        }
        throw thenable;
      }
      function mapIntoArray(children, array, escapedPrefix, nameSoFar, callback) {
        var type = typeof children;
        if ("undefined" === type || "boolean" === type) children = null;
        var invokeCallback = false;
        if (null === children) invokeCallback = true;
        else
          switch (type) {
            case "bigint":
            case "string":
            case "number":
              invokeCallback = true;
              break;
            case "object":
              switch (children.$$typeof) {
                case REACT_ELEMENT_TYPE:
                case REACT_PORTAL_TYPE:
                  invokeCallback = true;
                  break;
                case REACT_LAZY_TYPE:
                  return invokeCallback = children._init, mapIntoArray(
                    invokeCallback(children._payload),
                    array,
                    escapedPrefix,
                    nameSoFar,
                    callback
                  );
              }
          }
        if (invokeCallback) {
          invokeCallback = children;
          callback = callback(invokeCallback);
          var childKey = "" === nameSoFar ? "." + getElementKey(invokeCallback, 0) : nameSoFar;
          isArrayImpl(callback) ? (escapedPrefix = "", null != childKey && (escapedPrefix = childKey.replace(userProvidedKeyEscapeRegex, "$&/") + "/"), mapIntoArray(callback, array, escapedPrefix, "", function(c) {
            return c;
          })) : null != callback && (isValidElement(callback) && (null != callback.key && (invokeCallback && invokeCallback.key === callback.key || checkKeyStringCoercion(callback.key)), escapedPrefix = cloneAndReplaceKey(
            callback,
            escapedPrefix + (null == callback.key || invokeCallback && invokeCallback.key === callback.key ? "" : ("" + callback.key).replace(
              userProvidedKeyEscapeRegex,
              "$&/"
            ) + "/") + childKey
          ), "" !== nameSoFar && null != invokeCallback && isValidElement(invokeCallback) && null == invokeCallback.key && invokeCallback._store && !invokeCallback._store.validated && (escapedPrefix._store.validated = 2), callback = escapedPrefix), array.push(callback));
          return 1;
        }
        invokeCallback = 0;
        childKey = "" === nameSoFar ? "." : nameSoFar + ":";
        if (isArrayImpl(children))
          for (var i = 0; i < children.length; i++)
            nameSoFar = children[i], type = childKey + getElementKey(nameSoFar, i), invokeCallback += mapIntoArray(
              nameSoFar,
              array,
              escapedPrefix,
              type,
              callback
            );
        else if (i = getIteratorFn(children), "function" === typeof i)
          for (i === children.entries && (didWarnAboutMaps || console.warn(
            "Using Maps as children is not supported. Use an array of keyed ReactElements instead."
          ), didWarnAboutMaps = true), children = i.call(children), i = 0; !(nameSoFar = children.next()).done; )
            nameSoFar = nameSoFar.value, type = childKey + getElementKey(nameSoFar, i++), invokeCallback += mapIntoArray(
              nameSoFar,
              array,
              escapedPrefix,
              type,
              callback
            );
        else if ("object" === type) {
          if ("function" === typeof children.then)
            return mapIntoArray(
              resolveThenable(children),
              array,
              escapedPrefix,
              nameSoFar,
              callback
            );
          array = String(children);
          throw Error(
            "Objects are not valid as a React child (found: " + ("[object Object]" === array ? "object with keys {" + Object.keys(children).join(", ") + "}" : array) + "). If you meant to render a collection of children, use an array instead."
          );
        }
        return invokeCallback;
      }
      function mapChildren(children, func, context) {
        if (null == children) return children;
        var result = [], count = 0;
        mapIntoArray(children, result, "", "", function(child) {
          return func.call(context, child, count++);
        });
        return result;
      }
      function lazyInitializer(payload) {
        if (-1 === payload._status) {
          var resolveDebugValue = null, rejectDebugValue = null, ioInfo = payload._ioInfo;
          null != ioInfo && (ioInfo.start = ioInfo.end = performance.now(), ioInfo.value = new Promise(function(resolve, reject) {
            resolveDebugValue = resolve;
            rejectDebugValue = reject;
          }));
          ioInfo = payload._result;
          var thenable = ioInfo();
          thenable.then(
            function(moduleObject) {
              if (0 === payload._status || -1 === payload._status) {
                payload._status = 1;
                payload._result = moduleObject;
                var _ioInfo = payload._ioInfo;
                if (null != _ioInfo) {
                  _ioInfo.end = performance.now();
                  var debugValue = null == moduleObject ? void 0 : moduleObject.default;
                  resolveDebugValue(debugValue);
                  _ioInfo.value.status = "fulfilled";
                  _ioInfo.value.value = debugValue;
                }
                void 0 === thenable.status && (thenable.status = "fulfilled", thenable.value = moduleObject);
              }
            },
            function(error) {
              if (0 === payload._status || -1 === payload._status) {
                payload._status = 2;
                payload._result = error;
                var _ioInfo2 = payload._ioInfo;
                null != _ioInfo2 && (_ioInfo2.end = performance.now(), _ioInfo2.value.then(noop, noop), rejectDebugValue(error), _ioInfo2.value.status = "rejected", _ioInfo2.value.reason = error);
                void 0 === thenable.status && (thenable.status = "rejected", thenable.reason = error);
              }
            }
          );
          ioInfo = payload._ioInfo;
          if (null != ioInfo) {
            var displayName = thenable.displayName;
            "string" === typeof displayName && (ioInfo.name = displayName);
          }
          -1 === payload._status && (payload._status = 0, payload._result = thenable);
        }
        if (1 === payload._status)
          return ioInfo = payload._result, void 0 === ioInfo && console.error(
            "lazy: Expected the result of a dynamic import() call. Instead received: %s\n\nYour code should look like: \n  const MyComponent = lazy(() => import('./MyComponent'))\n\nDid you accidentally put curly braces around the import?",
            ioInfo
          ), "default" in ioInfo || console.error(
            "lazy: Expected the result of a dynamic import() call. Instead received: %s\n\nYour code should look like: \n  const MyComponent = lazy(() => import('./MyComponent'))",
            ioInfo
          ), ioInfo.default;
        throw payload._result;
      }
      function resolveDispatcher() {
        var dispatcher = ReactSharedInternals.H;
        null === dispatcher && console.error(
          "Invalid hook call. Hooks can only be called inside of the body of a function component. This could happen for one of the following reasons:\n1. You might have mismatching versions of React and the renderer (such as React DOM)\n2. You might be breaking the Rules of Hooks\n3. You might have more than one copy of React in the same app\nSee https://react.dev/link/invalid-hook-call for tips about how to debug and fix this problem."
        );
        return dispatcher;
      }
      function releaseAsyncTransition() {
        ReactSharedInternals.asyncTransitions--;
      }
      function startTransition(scope) {
        var prevTransition = ReactSharedInternals.T, currentTransition = {};
        currentTransition.types = null !== prevTransition ? prevTransition.types : null;
        currentTransition._updatedFibers = /* @__PURE__ */ new Set();
        ReactSharedInternals.T = currentTransition;
        try {
          var returnValue = scope(), onStartTransitionFinish = ReactSharedInternals.S;
          null !== onStartTransitionFinish && onStartTransitionFinish(currentTransition, returnValue);
          "object" === typeof returnValue && null !== returnValue && "function" === typeof returnValue.then && (ReactSharedInternals.asyncTransitions++, returnValue.then(releaseAsyncTransition, releaseAsyncTransition), returnValue.then(noop, reportGlobalError));
        } catch (error) {
          reportGlobalError(error);
        } finally {
          null === prevTransition && currentTransition._updatedFibers && (scope = currentTransition._updatedFibers.size, currentTransition._updatedFibers.clear(), 10 < scope && console.warn(
            "Detected a large number of updates inside startTransition. If this is due to a subscription please re-write it to use React provided hooks. Otherwise concurrent mode guarantees are off the table."
          )), null !== prevTransition && null !== currentTransition.types && (null !== prevTransition.types && prevTransition.types !== currentTransition.types && console.error(
            "We expected inner Transitions to have transferred the outer types set and that you cannot add to the outer Transition while inside the inner.This is a bug in React."
          ), prevTransition.types = currentTransition.types), ReactSharedInternals.T = prevTransition;
        }
      }
      function addTransitionType(type) {
        var transition = ReactSharedInternals.T;
        if (null !== transition) {
          var transitionTypes = transition.types;
          null === transitionTypes ? transition.types = [type] : -1 === transitionTypes.indexOf(type) && transitionTypes.push(type);
        } else
          0 === ReactSharedInternals.asyncTransitions && console.error(
            "addTransitionType can only be called inside a `startTransition()` callback. It must be associated with a specific Transition."
          ), startTransition(addTransitionType.bind(null, type));
      }
      function enqueueTask(task) {
        if (null === enqueueTaskImpl)
          try {
            var requireString = ("require" + Math.random()).slice(0, 7);
            enqueueTaskImpl = (module2 && module2[requireString]).call(
              module2,
              "timers"
            ).setImmediate;
          } catch (_err) {
            enqueueTaskImpl = function(callback) {
              false === didWarnAboutMessageChannel && (didWarnAboutMessageChannel = true, "undefined" === typeof MessageChannel && console.error(
                "This browser does not have a MessageChannel implementation, so enqueuing tasks via await act(async () => ...) will fail. Please file an issue at https://github.com/facebook/react/issues if you encounter this warning."
              ));
              var channel = new MessageChannel();
              channel.port1.onmessage = callback;
              channel.port2.postMessage(void 0);
            };
          }
        return enqueueTaskImpl(task);
      }
      function aggregateErrors(errors) {
        return 1 < errors.length && "function" === typeof AggregateError ? new AggregateError(errors) : errors[0];
      }
      function popActScope(prevActQueue, prevActScopeDepth) {
        prevActScopeDepth !== actScopeDepth - 1 && console.error(
          "You seem to have overlapping act() calls, this is not supported. Be sure to await previous act() calls before making a new one. "
        );
        actScopeDepth = prevActScopeDepth;
      }
      function recursivelyFlushAsyncActWork(returnValue, resolve, reject) {
        var queue = ReactSharedInternals.actQueue;
        if (null !== queue)
          if (0 !== queue.length)
            try {
              flushActQueue(queue);
              enqueueTask(function() {
                return recursivelyFlushAsyncActWork(returnValue, resolve, reject);
              });
              return;
            } catch (error) {
              ReactSharedInternals.thrownErrors.push(error);
            }
          else ReactSharedInternals.actQueue = null;
        0 < ReactSharedInternals.thrownErrors.length ? (queue = aggregateErrors(ReactSharedInternals.thrownErrors), ReactSharedInternals.thrownErrors.length = 0, reject(queue)) : resolve(returnValue);
      }
      function flushActQueue(queue) {
        if (!isFlushing) {
          isFlushing = true;
          var i = 0;
          try {
            for (; i < queue.length; i++) {
              var callback = queue[i];
              do {
                ReactSharedInternals.didUsePromise = false;
                var continuation = callback(false);
                if (null !== continuation) {
                  if (ReactSharedInternals.didUsePromise) {
                    queue[i] = callback;
                    queue.splice(0, i);
                    return;
                  }
                  callback = continuation;
                } else break;
              } while (1);
            }
            queue.length = 0;
          } catch (error) {
            queue.splice(0, i + 1), ReactSharedInternals.thrownErrors.push(error);
          } finally {
            isFlushing = false;
          }
        }
      }
      "undefined" !== typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ && "function" === typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.registerInternalModuleStart && __REACT_DEVTOOLS_GLOBAL_HOOK__.registerInternalModuleStart(Error());
      var REACT_ELEMENT_TYPE = /* @__PURE__ */ Symbol.for("react.transitional.element"), REACT_PORTAL_TYPE = /* @__PURE__ */ Symbol.for("react.portal"), REACT_FRAGMENT_TYPE = /* @__PURE__ */ Symbol.for("react.fragment"), REACT_STRICT_MODE_TYPE = /* @__PURE__ */ Symbol.for("react.strict_mode"), REACT_PROFILER_TYPE = /* @__PURE__ */ Symbol.for("react.profiler"), REACT_CONSUMER_TYPE = /* @__PURE__ */ Symbol.for("react.consumer"), REACT_CONTEXT_TYPE = /* @__PURE__ */ Symbol.for("react.context"), REACT_FORWARD_REF_TYPE = /* @__PURE__ */ Symbol.for("react.forward_ref"), REACT_SUSPENSE_TYPE = /* @__PURE__ */ Symbol.for("react.suspense"), REACT_SUSPENSE_LIST_TYPE = /* @__PURE__ */ Symbol.for("react.suspense_list"), REACT_MEMO_TYPE = /* @__PURE__ */ Symbol.for("react.memo"), REACT_LAZY_TYPE = /* @__PURE__ */ Symbol.for("react.lazy"), REACT_ACTIVITY_TYPE = /* @__PURE__ */ Symbol.for("react.activity"), REACT_VIEW_TRANSITION_TYPE = /* @__PURE__ */ Symbol.for("react.view_transition"), MAYBE_ITERATOR_SYMBOL = Symbol.iterator, didWarnStateUpdateForUnmountedComponent = {}, ReactNoopUpdateQueue = {
        isMounted: function() {
          return false;
        },
        enqueueForceUpdate: function(publicInstance) {
          warnNoop(publicInstance, "forceUpdate");
        },
        enqueueReplaceState: function(publicInstance) {
          warnNoop(publicInstance, "replaceState");
        },
        enqueueSetState: function(publicInstance) {
          warnNoop(publicInstance, "setState");
        }
      }, assign = Object.assign, emptyObject = {};
      Object.freeze(emptyObject);
      Component.prototype.isReactComponent = {};
      Component.prototype.setState = function(partialState, callback) {
        if ("object" !== typeof partialState && "function" !== typeof partialState && null != partialState)
          throw Error(
            "takes an object of state variables to update or a function which returns an object of state variables."
          );
        this.updater.enqueueSetState(this, partialState, callback, "setState");
      };
      Component.prototype.forceUpdate = function(callback) {
        this.updater.enqueueForceUpdate(this, callback, "forceUpdate");
      };
      var deprecatedAPIs = {
        isMounted: [
          "isMounted",
          "Instead, make sure to clean up subscriptions and pending requests in componentWillUnmount to prevent memory leaks."
        ],
        replaceState: [
          "replaceState",
          "Refactor your code to use setState instead (see https://github.com/facebook/react/issues/3236)."
        ]
      };
      for (fnName in deprecatedAPIs)
        deprecatedAPIs.hasOwnProperty(fnName) && defineDeprecationWarning(fnName, deprecatedAPIs[fnName]);
      ComponentDummy.prototype = Component.prototype;
      deprecatedAPIs = PureComponent.prototype = new ComponentDummy();
      deprecatedAPIs.constructor = PureComponent;
      assign(deprecatedAPIs, Component.prototype);
      deprecatedAPIs.isPureReactComponent = true;
      var isArrayImpl = Array.isArray, REACT_CLIENT_REFERENCE = /* @__PURE__ */ Symbol.for("react.client.reference"), ReactSharedInternals = {
        H: null,
        A: null,
        T: null,
        S: null,
        actQueue: null,
        asyncTransitions: 0,
        isBatchingLegacy: false,
        didScheduleLegacyUpdate: false,
        didUsePromise: false,
        thrownErrors: [],
        getCurrentStack: null,
        recentlyCreatedOwnerStacks: 0
      }, hasOwnProperty = Object.prototype.hasOwnProperty, createTask = console.createTask ? console.createTask : function() {
        return null;
      };
      deprecatedAPIs = {
        react_stack_bottom_frame: function(callStackForError) {
          return callStackForError();
        }
      };
      var specialPropKeyWarningShown, didWarnAboutOldJSXRuntime;
      var didWarnAboutElementRef = {};
      var unknownOwnerDebugStack = deprecatedAPIs.react_stack_bottom_frame.bind(
        deprecatedAPIs,
        UnknownOwner
      )();
      var unknownOwnerDebugTask = createTask(getTaskName(UnknownOwner));
      var didWarnAboutMaps = false, userProvidedKeyEscapeRegex = /\/+/g, reportGlobalError = "function" === typeof reportError ? reportError : function(error) {
        if ("object" === typeof window && "function" === typeof window.ErrorEvent) {
          var event = new window.ErrorEvent("error", {
            bubbles: true,
            cancelable: true,
            message: "object" === typeof error && null !== error && "string" === typeof error.message ? String(error.message) : String(error),
            error
          });
          if (!window.dispatchEvent(event)) return;
        } else if ("object" === typeof process && "function" === typeof process.emit) {
          process.emit("uncaughtException", error);
          return;
        }
        console.error(error);
      }, didWarnAboutMessageChannel = false, enqueueTaskImpl = null, actScopeDepth = 0, didWarnNoAwaitAct = false, isFlushing = false, queueSeveralMicrotasks = "function" === typeof queueMicrotask ? function(callback) {
        queueMicrotask(function() {
          return queueMicrotask(callback);
        });
      } : enqueueTask;
      deprecatedAPIs = Object.freeze({
        __proto__: null,
        c: function(size) {
          return resolveDispatcher().useMemoCache(size);
        }
      });
      var fnName = {
        map: mapChildren,
        forEach: function(children, forEachFunc, forEachContext) {
          mapChildren(
            children,
            function() {
              forEachFunc.apply(this, arguments);
            },
            forEachContext
          );
        },
        count: function(children) {
          var n = 0;
          mapChildren(children, function() {
            n++;
          });
          return n;
        },
        toArray: function(children) {
          return mapChildren(children, function(child) {
            return child;
          }) || [];
        },
        only: function(children) {
          if (!isValidElement(children))
            throw Error(
              "React.Children.only expected to receive a single React element child."
            );
          return children;
        }
      };
      exports2.Activity = REACT_ACTIVITY_TYPE;
      exports2.Children = fnName;
      exports2.Component = Component;
      exports2.Fragment = REACT_FRAGMENT_TYPE;
      exports2.Profiler = REACT_PROFILER_TYPE;
      exports2.PureComponent = PureComponent;
      exports2.StrictMode = REACT_STRICT_MODE_TYPE;
      exports2.Suspense = REACT_SUSPENSE_TYPE;
      exports2.ViewTransition = REACT_VIEW_TRANSITION_TYPE;
      exports2.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = ReactSharedInternals;
      exports2.__COMPILER_RUNTIME = deprecatedAPIs;
      exports2.act = function(callback) {
        var prevActQueue = ReactSharedInternals.actQueue, prevActScopeDepth = actScopeDepth;
        actScopeDepth++;
        var queue = ReactSharedInternals.actQueue = null !== prevActQueue ? prevActQueue : [], didAwaitActCall = false;
        try {
          var result = callback();
        } catch (error) {
          ReactSharedInternals.thrownErrors.push(error);
        }
        if (0 < ReactSharedInternals.thrownErrors.length)
          throw popActScope(prevActQueue, prevActScopeDepth), callback = aggregateErrors(ReactSharedInternals.thrownErrors), ReactSharedInternals.thrownErrors.length = 0, callback;
        if (null !== result && "object" === typeof result && "function" === typeof result.then) {
          var thenable = result;
          queueSeveralMicrotasks(function() {
            didAwaitActCall || didWarnNoAwaitAct || (didWarnNoAwaitAct = true, console.error(
              "You called act(async () => ...) without await. This could lead to unexpected testing behaviour, interleaving multiple act calls and mixing their scopes. You should - await act(async () => ...);"
            ));
          });
          return {
            then: function(resolve, reject) {
              didAwaitActCall = true;
              thenable.then(
                function(returnValue) {
                  popActScope(prevActQueue, prevActScopeDepth);
                  if (0 === prevActScopeDepth) {
                    try {
                      flushActQueue(queue), enqueueTask(function() {
                        return recursivelyFlushAsyncActWork(
                          returnValue,
                          resolve,
                          reject
                        );
                      });
                    } catch (error$0) {
                      ReactSharedInternals.thrownErrors.push(error$0);
                    }
                    if (0 < ReactSharedInternals.thrownErrors.length) {
                      var _thrownError = aggregateErrors(
                        ReactSharedInternals.thrownErrors
                      );
                      ReactSharedInternals.thrownErrors.length = 0;
                      reject(_thrownError);
                    }
                  } else resolve(returnValue);
                },
                function(error) {
                  popActScope(prevActQueue, prevActScopeDepth);
                  0 < ReactSharedInternals.thrownErrors.length ? (error = aggregateErrors(
                    ReactSharedInternals.thrownErrors
                  ), ReactSharedInternals.thrownErrors.length = 0, reject(error)) : reject(error);
                }
              );
            }
          };
        }
        var returnValue$jscomp$0 = result;
        popActScope(prevActQueue, prevActScopeDepth);
        0 === prevActScopeDepth && (flushActQueue(queue), 0 !== queue.length && queueSeveralMicrotasks(function() {
          didAwaitActCall || didWarnNoAwaitAct || (didWarnNoAwaitAct = true, console.error(
            "A component suspended inside an `act` scope, but the `act` call was not awaited. When testing React components that depend on asynchronous data, you must await the result:\n\nawait act(() => ...)"
          ));
        }), ReactSharedInternals.actQueue = null);
        if (0 < ReactSharedInternals.thrownErrors.length)
          throw callback = aggregateErrors(ReactSharedInternals.thrownErrors), ReactSharedInternals.thrownErrors.length = 0, callback;
        return {
          then: function(resolve, reject) {
            didAwaitActCall = true;
            0 === prevActScopeDepth ? (ReactSharedInternals.actQueue = queue, enqueueTask(function() {
              return recursivelyFlushAsyncActWork(
                returnValue$jscomp$0,
                resolve,
                reject
              );
            })) : resolve(returnValue$jscomp$0);
          }
        };
      };
      exports2.addTransitionType = addTransitionType;
      exports2.cache = function(fn) {
        return function() {
          return fn.apply(null, arguments);
        };
      };
      exports2.cacheSignal = function() {
        return null;
      };
      exports2.captureOwnerStack = function() {
        var getCurrentStack = ReactSharedInternals.getCurrentStack;
        return null === getCurrentStack ? null : getCurrentStack();
      };
      exports2.cloneElement = function(element, config, children) {
        if (null === element || void 0 === element)
          throw Error(
            "The argument must be a React element, but you passed " + element + "."
          );
        var props = assign({}, element.props), key = element.key, owner = element._owner;
        if (null != config) {
          var JSCompiler_inline_result;
          a: {
            if (hasOwnProperty.call(config, "ref") && (JSCompiler_inline_result = Object.getOwnPropertyDescriptor(
              config,
              "ref"
            ).get) && JSCompiler_inline_result.isReactWarning) {
              JSCompiler_inline_result = false;
              break a;
            }
            JSCompiler_inline_result = void 0 !== config.ref;
          }
          JSCompiler_inline_result && (owner = getOwner());
          hasValidKey(config) && (checkKeyStringCoercion(config.key), key = "" + config.key);
          for (propName in config)
            !hasOwnProperty.call(config, propName) || "key" === propName || "__self" === propName || "__source" === propName || "ref" === propName && void 0 === config.ref || (props[propName] = config[propName]);
        }
        var propName = arguments.length - 2;
        if (1 === propName) props.children = children;
        else if (1 < propName) {
          JSCompiler_inline_result = Array(propName);
          for (var i = 0; i < propName; i++)
            JSCompiler_inline_result[i] = arguments[i + 2];
          props.children = JSCompiler_inline_result;
        }
        props = ReactElement(
          element.type,
          key,
          props,
          owner,
          element._debugStack,
          element._debugTask
        );
        for (key = 2; key < arguments.length; key++)
          validateChildKeys(arguments[key]);
        return props;
      };
      exports2.createContext = function(defaultValue) {
        defaultValue = {
          $$typeof: REACT_CONTEXT_TYPE,
          _currentValue: defaultValue,
          _currentValue2: defaultValue,
          _threadCount: 0,
          Provider: null,
          Consumer: null
        };
        defaultValue.Provider = defaultValue;
        defaultValue.Consumer = {
          $$typeof: REACT_CONSUMER_TYPE,
          _context: defaultValue
        };
        defaultValue._currentRenderer = null;
        defaultValue._currentRenderer2 = null;
        return defaultValue;
      };
      exports2.createElement = function(type, config, children) {
        for (var i = 2; i < arguments.length; i++)
          validateChildKeys(arguments[i]);
        var propName;
        i = {};
        var key = null;
        if (null != config)
          for (propName in didWarnAboutOldJSXRuntime || !("__self" in config) || "key" in config || (didWarnAboutOldJSXRuntime = true, console.warn(
            "Your app (or one of its dependencies) is using an outdated JSX transform. Update to the modern JSX transform for faster performance: https://react.dev/link/new-jsx-transform"
          )), hasValidKey(config) && (checkKeyStringCoercion(config.key), key = "" + config.key), config)
            hasOwnProperty.call(config, propName) && "key" !== propName && "__self" !== propName && "__source" !== propName && (i[propName] = config[propName]);
        var childrenLength = arguments.length - 2;
        if (1 === childrenLength) i.children = children;
        else if (1 < childrenLength) {
          for (var childArray = Array(childrenLength), _i = 0; _i < childrenLength; _i++)
            childArray[_i] = arguments[_i + 2];
          Object.freeze && Object.freeze(childArray);
          i.children = childArray;
        }
        if (type && type.defaultProps)
          for (propName in childrenLength = type.defaultProps, childrenLength)
            void 0 === i[propName] && (i[propName] = childrenLength[propName]);
        key && defineKeyPropWarningGetter(
          i,
          "function" === typeof type ? type.displayName || type.name || "Unknown" : type
        );
        (propName = 1e4 > ReactSharedInternals.recentlyCreatedOwnerStacks++) ? (childArray = Error.stackTraceLimit, Error.stackTraceLimit = 10, childrenLength = Error("react-stack-top-frame"), Error.stackTraceLimit = childArray) : childrenLength = unknownOwnerDebugStack;
        return ReactElement(
          type,
          key,
          i,
          getOwner(),
          childrenLength,
          propName ? createTask(getTaskName(type)) : unknownOwnerDebugTask
        );
      };
      exports2.createRef = function() {
        var refObject = { current: null };
        Object.seal(refObject);
        return refObject;
      };
      exports2.forwardRef = function(render) {
        null != render && render.$$typeof === REACT_MEMO_TYPE ? console.error(
          "forwardRef requires a render function but received a `memo` component. Instead of forwardRef(memo(...)), use memo(forwardRef(...))."
        ) : "function" !== typeof render ? console.error(
          "forwardRef requires a render function but was given %s.",
          null === render ? "null" : typeof render
        ) : 0 !== render.length && 2 !== render.length && console.error(
          "forwardRef render functions accept exactly two parameters: props and ref. %s",
          1 === render.length ? "Did you forget to use the ref parameter?" : "Any additional parameter will be undefined."
        );
        null != render && null != render.defaultProps && console.error(
          "forwardRef render functions do not support defaultProps. Did you accidentally pass a React component?"
        );
        var elementType = { $$typeof: REACT_FORWARD_REF_TYPE, render }, ownName;
        Object.defineProperty(elementType, "displayName", {
          enumerable: false,
          configurable: true,
          get: function() {
            return ownName;
          },
          set: function(name) {
            ownName = name;
            render.name || render.displayName || (Object.defineProperty(render, "name", { value: name }), render.displayName = name);
          }
        });
        return elementType;
      };
      exports2.isValidElement = isValidElement;
      exports2.lazy = function(ctor) {
        ctor = { _status: -1, _result: ctor };
        var lazyType = {
          $$typeof: REACT_LAZY_TYPE,
          _payload: ctor,
          _init: lazyInitializer
        }, ioInfo = {
          name: "lazy",
          start: -1,
          end: -1,
          value: null,
          owner: null,
          debugStack: Error("react-stack-top-frame"),
          debugTask: console.createTask ? console.createTask("lazy()") : null
        };
        ctor._ioInfo = ioInfo;
        lazyType._debugInfo = [{ awaited: ioInfo }];
        return lazyType;
      };
      exports2.memo = function(type, compare) {
        null == type && console.error(
          "memo: The first argument must be a component. Instead received: %s",
          null === type ? "null" : typeof type
        );
        compare = {
          $$typeof: REACT_MEMO_TYPE,
          type,
          compare: void 0 === compare ? null : compare
        };
        var ownName;
        Object.defineProperty(compare, "displayName", {
          enumerable: false,
          configurable: true,
          get: function() {
            return ownName;
          },
          set: function(name) {
            ownName = name;
            type.name || type.displayName || (Object.defineProperty(type, "name", { value: name }), type.displayName = name);
          }
        });
        return compare;
      };
      exports2.startTransition = startTransition;
      exports2.unstable_useCacheRefresh = function() {
        return resolveDispatcher().useCacheRefresh();
      };
      exports2.use = function(usable) {
        return resolveDispatcher().use(usable);
      };
      exports2.useActionState = function(action, initialState, permalink) {
        return resolveDispatcher().useActionState(
          action,
          initialState,
          permalink
        );
      };
      exports2.useCallback = function(callback, deps) {
        return resolveDispatcher().useCallback(callback, deps);
      };
      exports2.useContext = function(Context) {
        var dispatcher = resolveDispatcher();
        Context.$$typeof === REACT_CONSUMER_TYPE && console.error(
          "Calling useContext(Context.Consumer) is not supported and will cause bugs. Did you mean to call useContext(Context) instead?"
        );
        return dispatcher.useContext(Context);
      };
      exports2.useDebugValue = function(value, formatterFn) {
        return resolveDispatcher().useDebugValue(value, formatterFn);
      };
      exports2.useDeferredValue = function(value, initialValue) {
        return resolveDispatcher().useDeferredValue(value, initialValue);
      };
      exports2.useEffect = function(create, deps) {
        null == create && console.warn(
          "React Hook useEffect requires an effect callback. Did you forget to pass a callback to the hook?"
        );
        return resolveDispatcher().useEffect(create, deps);
      };
      exports2.useEffectEvent = function(callback) {
        return resolveDispatcher().useEffectEvent(callback);
      };
      exports2.useId = function() {
        return resolveDispatcher().useId();
      };
      exports2.useImperativeHandle = function(ref, create, deps) {
        return resolveDispatcher().useImperativeHandle(ref, create, deps);
      };
      exports2.useInsertionEffect = function(create, deps) {
        null == create && console.warn(
          "React Hook useInsertionEffect requires an effect callback. Did you forget to pass a callback to the hook?"
        );
        return resolveDispatcher().useInsertionEffect(create, deps);
      };
      exports2.useLayoutEffect = function(create, deps) {
        null == create && console.warn(
          "React Hook useLayoutEffect requires an effect callback. Did you forget to pass a callback to the hook?"
        );
        return resolveDispatcher().useLayoutEffect(create, deps);
      };
      exports2.useMemo = function(create, deps) {
        return resolveDispatcher().useMemo(create, deps);
      };
      exports2.useOptimistic = function(passthrough, reducer) {
        return resolveDispatcher().useOptimistic(passthrough, reducer);
      };
      exports2.useReducer = function(reducer, initialArg, init) {
        return resolveDispatcher().useReducer(reducer, initialArg, init);
      };
      exports2.useRef = function(initialValue) {
        return resolveDispatcher().useRef(initialValue);
      };
      exports2.useState = function(initialState) {
        return resolveDispatcher().useState(initialState);
      };
      exports2.useSyncExternalStore = function(subscribe, getSnapshot, getServerSnapshot) {
        return resolveDispatcher().useSyncExternalStore(
          subscribe,
          getSnapshot,
          getServerSnapshot
        );
      };
      exports2.useTransition = function() {
        return resolveDispatcher().useTransition();
      };
      exports2.version = "19.3.0";
      "undefined" !== typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ && "function" === typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.registerInternalModuleStop && __REACT_DEVTOOLS_GLOBAL_HOOK__.registerInternalModuleStop(Error());
    })();
  }
});

// node_modules/.pnpm/react@19.3.0/node_modules/react/index.js
var require_react = __commonJS({
  "node_modules/.pnpm/react@19.3.0/node_modules/react/index.js"(exports2, module2) {
    "use strict";
    if (process.env.NODE_ENV === "production") {
      module2.exports = require_react_production();
    } else {
      module2.exports = require_react_development();
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/client/components/hooks-server-context.js
var require_hooks_server_context = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/client/components/hooks-server-context.js"(exports2, module2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      DynamicServerError: function() {
        return DynamicServerError;
      },
      isDynamicServerError: function() {
        return isDynamicServerError;
      }
    });
    var DYNAMIC_ERROR_CODE = "DYNAMIC_SERVER_USAGE";
    var DynamicServerError = class extends Error {
      constructor(description) {
        super("Dynamic server usage: " + description), this.description = description, this.digest = DYNAMIC_ERROR_CODE;
      }
    };
    function isDynamicServerError(err) {
      if (typeof err !== "object" || err === null || !("digest" in err) || typeof err.digest !== "string") {
        return false;
      }
      return err.digest === DYNAMIC_ERROR_CODE;
    }
    if ((typeof exports2.default === "function" || typeof exports2.default === "object" && exports2.default !== null) && typeof exports2.default.__esModule === "undefined") {
      Object.defineProperty(exports2.default, "__esModule", { value: true });
      Object.assign(exports2.default, exports2);
      module2.exports = exports2.default;
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/client/components/static-generation-bailout.js
var require_static_generation_bailout = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/client/components/static-generation-bailout.js"(exports2, module2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      StaticGenBailoutError: function() {
        return StaticGenBailoutError;
      },
      isStaticGenBailoutError: function() {
        return isStaticGenBailoutError;
      }
    });
    var NEXT_STATIC_GEN_BAILOUT = "NEXT_STATIC_GEN_BAILOUT";
    var StaticGenBailoutError = class extends Error {
      constructor(...args) {
        super(...args), this.code = NEXT_STATIC_GEN_BAILOUT;
      }
    };
    function isStaticGenBailoutError(error) {
      if (typeof error !== "object" || error === null || !("code" in error)) {
        return false;
      }
      return error.code === NEXT_STATIC_GEN_BAILOUT;
    }
    if ((typeof exports2.default === "function" || typeof exports2.default === "object" && exports2.default !== null) && typeof exports2.default.__esModule === "undefined") {
      Object.defineProperty(exports2.default, "__esModule", { value: true });
      Object.assign(exports2.default, exports2);
      module2.exports = exports2.default;
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/dynamic-rendering-utils.js
var require_dynamic_rendering_utils = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/dynamic-rendering-utils.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      isHangingPromiseRejectionError: function() {
        return isHangingPromiseRejectionError;
      },
      makeDevtoolsIOAwarePromise: function() {
        return makeDevtoolsIOAwarePromise;
      },
      makeHangingPromise: function() {
        return makeHangingPromise;
      }
    });
    function isHangingPromiseRejectionError(err) {
      if (typeof err !== "object" || err === null || !("digest" in err)) {
        return false;
      }
      return err.digest === HANGING_PROMISE_REJECTION;
    }
    var HANGING_PROMISE_REJECTION = "HANGING_PROMISE_REJECTION";
    var HangingPromiseRejectionError = class extends Error {
      constructor(route, expression) {
        super(`During prerendering, ${expression} rejects when the prerender is complete. Typically these errors are handled by React but if you move ${expression} to a different context by using \`setTimeout\`, \`after\`, or similar functions you may observe this error and you should handle it in that context. This occurred at route "${route}".`), this.route = route, this.expression = expression, this.digest = HANGING_PROMISE_REJECTION;
      }
    };
    var abortListenersBySignal = /* @__PURE__ */ new WeakMap();
    function makeHangingPromise(signal, route, expression) {
      if (signal.aborted) {
        return Promise.reject(new HangingPromiseRejectionError(route, expression));
      } else {
        const hangingPromise = new Promise((_, reject) => {
          const boundRejection = reject.bind(null, new HangingPromiseRejectionError(route, expression));
          let currentListeners = abortListenersBySignal.get(signal);
          if (currentListeners) {
            currentListeners.push(boundRejection);
          } else {
            const listeners = [
              boundRejection
            ];
            abortListenersBySignal.set(signal, listeners);
            signal.addEventListener("abort", () => {
              for (let i = 0; i < listeners.length; i++) {
                listeners[i]();
              }
            }, {
              once: true
            });
          }
        });
        hangingPromise.catch(ignoreReject);
        return hangingPromise;
      }
    }
    function ignoreReject() {
    }
    function makeDevtoolsIOAwarePromise(underlying) {
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(underlying);
        }, 0);
      });
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/lib/framework/boundary-constants.js
var require_boundary_constants = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/lib/framework/boundary-constants.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      METADATA_BOUNDARY_NAME: function() {
        return METADATA_BOUNDARY_NAME;
      },
      OUTLET_BOUNDARY_NAME: function() {
        return OUTLET_BOUNDARY_NAME;
      },
      ROOT_LAYOUT_BOUNDARY_NAME: function() {
        return ROOT_LAYOUT_BOUNDARY_NAME;
      },
      VIEWPORT_BOUNDARY_NAME: function() {
        return VIEWPORT_BOUNDARY_NAME;
      }
    });
    var METADATA_BOUNDARY_NAME = "__next_metadata_boundary__";
    var VIEWPORT_BOUNDARY_NAME = "__next_viewport_boundary__";
    var OUTLET_BOUNDARY_NAME = "__next_outlet_boundary__";
    var ROOT_LAYOUT_BOUNDARY_NAME = "__next_root_layout_boundary__";
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/lib/scheduler.js
var require_scheduler = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/lib/scheduler.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      atLeastOneTask: function() {
        return atLeastOneTask;
      },
      scheduleImmediate: function() {
        return scheduleImmediate;
      },
      scheduleOnNextTick: function() {
        return scheduleOnNextTick;
      },
      waitAtLeastOneReactRenderTask: function() {
        return waitAtLeastOneReactRenderTask;
      }
    });
    var scheduleOnNextTick = (cb) => {
      Promise.resolve().then(() => {
        if (process.env.NEXT_RUNTIME === "edge") {
          setTimeout(cb, 0);
        } else {
          process.nextTick(cb);
        }
      });
    };
    var scheduleImmediate = (cb) => {
      if (process.env.NEXT_RUNTIME === "edge") {
        setTimeout(cb, 0);
      } else {
        setImmediate(cb);
      }
    };
    function atLeastOneTask() {
      return new Promise((resolve) => scheduleImmediate(resolve));
    }
    function waitAtLeastOneReactRenderTask() {
      if (process.env.NEXT_RUNTIME === "edge") {
        return new Promise((r) => setTimeout(r, 0));
      } else {
        return new Promise((r) => setImmediate(r));
      }
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/shared/lib/lazy-dynamic/bailout-to-csr.js
var require_bailout_to_csr = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/shared/lib/lazy-dynamic/bailout-to-csr.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      BailoutToCSRError: function() {
        return BailoutToCSRError;
      },
      isBailoutToCSRError: function() {
        return isBailoutToCSRError;
      }
    });
    var BAILOUT_TO_CSR = "BAILOUT_TO_CLIENT_SIDE_RENDERING";
    var BailoutToCSRError = class extends Error {
      constructor(reason) {
        super("Bail out to client-side rendering: " + reason), this.reason = reason, this.digest = BAILOUT_TO_CSR;
      }
    };
    function isBailoutToCSRError(err) {
      if (typeof err !== "object" || err === null || !("digest" in err)) {
        return false;
      }
      return err.digest === BAILOUT_TO_CSR;
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/dynamic-rendering.js
var require_dynamic_rendering = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/dynamic-rendering.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      Postpone: function() {
        return Postpone;
      },
      PreludeState: function() {
        return PreludeState;
      },
      abortAndThrowOnSynchronousRequestDataAccess: function() {
        return abortAndThrowOnSynchronousRequestDataAccess;
      },
      abortOnSynchronousPlatformIOAccess: function() {
        return abortOnSynchronousPlatformIOAccess;
      },
      accessedDynamicData: function() {
        return accessedDynamicData;
      },
      annotateDynamicAccess: function() {
        return annotateDynamicAccess;
      },
      consumeDynamicAccess: function() {
        return consumeDynamicAccess;
      },
      createDynamicTrackingState: function() {
        return createDynamicTrackingState;
      },
      createDynamicValidationState: function() {
        return createDynamicValidationState;
      },
      createHangingInputAbortSignal: function() {
        return createHangingInputAbortSignal;
      },
      createRenderInBrowserAbortSignal: function() {
        return createRenderInBrowserAbortSignal;
      },
      delayUntilRuntimeStage: function() {
        return delayUntilRuntimeStage;
      },
      formatDynamicAPIAccesses: function() {
        return formatDynamicAPIAccesses;
      },
      getFirstDynamicReason: function() {
        return getFirstDynamicReason;
      },
      isDynamicPostpone: function() {
        return isDynamicPostpone;
      },
      isPrerenderInterruptedError: function() {
        return isPrerenderInterruptedError;
      },
      logDisallowedDynamicError: function() {
        return logDisallowedDynamicError;
      },
      markCurrentScopeAsDynamic: function() {
        return markCurrentScopeAsDynamic;
      },
      postponeWithTracking: function() {
        return postponeWithTracking;
      },
      throwIfDisallowedDynamic: function() {
        return throwIfDisallowedDynamic;
      },
      throwToInterruptStaticGeneration: function() {
        return throwToInterruptStaticGeneration;
      },
      trackAllowedDynamicAccess: function() {
        return trackAllowedDynamicAccess;
      },
      trackDynamicDataInDynamicRender: function() {
        return trackDynamicDataInDynamicRender;
      },
      trackSynchronousPlatformIOAccessInDev: function() {
        return trackSynchronousPlatformIOAccessInDev;
      },
      trackSynchronousRequestDataAccessInDev: function() {
        return trackSynchronousRequestDataAccessInDev;
      },
      useDynamicRouteParams: function() {
        return useDynamicRouteParams;
      },
      warnOnSyncDynamicError: function() {
        return warnOnSyncDynamicError;
      }
    });
    var _react = /* @__PURE__ */ _interop_require_default(require_react());
    var _hooksservercontext = require_hooks_server_context();
    var _staticgenerationbailout = require_static_generation_bailout();
    var _workunitasyncstorageexternal = require_work_unit_async_storage_external();
    var _workasyncstorageexternal = require_work_async_storage_external();
    var _dynamicrenderingutils = require_dynamic_rendering_utils();
    var _boundaryconstants = require_boundary_constants();
    var _scheduler = require_scheduler();
    var _bailouttocsr = require_bailout_to_csr();
    var _invarianterror = require_invariant_error();
    function _interop_require_default(obj) {
      return obj && obj.__esModule ? obj : {
        default: obj
      };
    }
    var hasPostpone = typeof _react.default.unstable_postpone === "function";
    function createDynamicTrackingState(isDebugDynamicAccesses) {
      return {
        isDebugDynamicAccesses,
        dynamicAccesses: [],
        syncDynamicErrorWithStack: null
      };
    }
    function createDynamicValidationState() {
      return {
        hasSuspenseAboveBody: false,
        hasDynamicMetadata: false,
        hasDynamicViewport: false,
        hasAllowedDynamic: false,
        dynamicErrors: []
      };
    }
    function getFirstDynamicReason(trackingState) {
      var _trackingState_dynamicAccesses_;
      return (_trackingState_dynamicAccesses_ = trackingState.dynamicAccesses[0]) == null ? void 0 : _trackingState_dynamicAccesses_.expression;
    }
    function markCurrentScopeAsDynamic(store, workUnitStore, expression) {
      if (workUnitStore) {
        switch (workUnitStore.type) {
          case "cache":
          case "unstable-cache":
            return;
          case "private-cache":
            return;
          case "prerender-legacy":
          case "prerender-ppr":
          case "request":
            break;
          default:
            workUnitStore;
        }
      }
      if (store.forceDynamic || store.forceStatic) return;
      if (store.dynamicShouldError) {
        throw Object.defineProperty(new _staticgenerationbailout.StaticGenBailoutError(`Route ${store.route} with \`dynamic = "error"\` couldn't be rendered statically because it used \`${expression}\`. See more info here: https://nextjs.org/docs/app/building-your-application/rendering/static-and-dynamic#dynamic-rendering`), "__NEXT_ERROR_CODE", {
          value: "E553",
          enumerable: false,
          configurable: true
        });
      }
      if (workUnitStore) {
        switch (workUnitStore.type) {
          case "prerender-ppr":
            return postponeWithTracking(store.route, expression, workUnitStore.dynamicTracking);
          case "prerender-legacy":
            workUnitStore.revalidate = 0;
            const err = Object.defineProperty(new _hooksservercontext.DynamicServerError(`Route ${store.route} couldn't be rendered statically because it used ${expression}. See more info here: https://nextjs.org/docs/messages/dynamic-server-error`), "__NEXT_ERROR_CODE", {
              value: "E550",
              enumerable: false,
              configurable: true
            });
            store.dynamicUsageDescription = expression;
            store.dynamicUsageStack = err.stack;
            throw err;
          case "request":
            if (process.env.NODE_ENV !== "production") {
              workUnitStore.usedDynamic = true;
            }
            break;
          default:
            workUnitStore;
        }
      }
    }
    function throwToInterruptStaticGeneration(expression, store, prerenderStore) {
      const err = Object.defineProperty(new _hooksservercontext.DynamicServerError(`Route ${store.route} couldn't be rendered statically because it used \`${expression}\`. See more info here: https://nextjs.org/docs/messages/dynamic-server-error`), "__NEXT_ERROR_CODE", {
        value: "E558",
        enumerable: false,
        configurable: true
      });
      prerenderStore.revalidate = 0;
      store.dynamicUsageDescription = expression;
      store.dynamicUsageStack = err.stack;
      throw err;
    }
    function trackDynamicDataInDynamicRender(workUnitStore) {
      switch (workUnitStore.type) {
        case "cache":
        case "unstable-cache":
          return;
        case "private-cache":
          return;
        case "prerender":
        case "prerender-runtime":
        case "prerender-legacy":
        case "prerender-ppr":
        case "prerender-client":
          break;
        case "request":
          if (process.env.NODE_ENV !== "production") {
            workUnitStore.usedDynamic = true;
          }
          break;
        default:
          workUnitStore;
      }
    }
    function abortOnSynchronousDynamicDataAccess(route, expression, prerenderStore) {
      const reason = `Route ${route} needs to bail out of prerendering at this point because it used ${expression}.`;
      const error = createPrerenderInterruptedError(reason);
      prerenderStore.controller.abort(error);
      const dynamicTracking = prerenderStore.dynamicTracking;
      if (dynamicTracking) {
        dynamicTracking.dynamicAccesses.push({
          // When we aren't debugging, we don't need to create another error for the
          // stack trace.
          stack: dynamicTracking.isDebugDynamicAccesses ? new Error().stack : void 0,
          expression
        });
      }
    }
    function abortOnSynchronousPlatformIOAccess(route, expression, errorWithStack, prerenderStore) {
      const dynamicTracking = prerenderStore.dynamicTracking;
      abortOnSynchronousDynamicDataAccess(route, expression, prerenderStore);
      if (dynamicTracking) {
        if (dynamicTracking.syncDynamicErrorWithStack === null) {
          dynamicTracking.syncDynamicErrorWithStack = errorWithStack;
        }
      }
    }
    function trackSynchronousPlatformIOAccessInDev(requestStore) {
      requestStore.prerenderPhase = false;
    }
    function abortAndThrowOnSynchronousRequestDataAccess(route, expression, errorWithStack, prerenderStore) {
      const prerenderSignal = prerenderStore.controller.signal;
      if (prerenderSignal.aborted === false) {
        abortOnSynchronousDynamicDataAccess(route, expression, prerenderStore);
        const dynamicTracking = prerenderStore.dynamicTracking;
        if (dynamicTracking) {
          if (dynamicTracking.syncDynamicErrorWithStack === null) {
            dynamicTracking.syncDynamicErrorWithStack = errorWithStack;
          }
        }
      }
      throw createPrerenderInterruptedError(`Route ${route} needs to bail out of prerendering at this point because it used ${expression}.`);
    }
    function warnOnSyncDynamicError(dynamicTracking) {
      if (dynamicTracking.syncDynamicErrorWithStack) {
        console.error(dynamicTracking.syncDynamicErrorWithStack);
      }
    }
    var trackSynchronousRequestDataAccessInDev = trackSynchronousPlatformIOAccessInDev;
    function Postpone({ reason, route }) {
      const prerenderStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      const dynamicTracking = prerenderStore && prerenderStore.type === "prerender-ppr" ? prerenderStore.dynamicTracking : null;
      postponeWithTracking(route, reason, dynamicTracking);
    }
    function postponeWithTracking(route, expression, dynamicTracking) {
      assertPostpone();
      if (dynamicTracking) {
        dynamicTracking.dynamicAccesses.push({
          // When we aren't debugging, we don't need to create another error for the
          // stack trace.
          stack: dynamicTracking.isDebugDynamicAccesses ? new Error().stack : void 0,
          expression
        });
      }
      _react.default.unstable_postpone(createPostponeReason(route, expression));
    }
    function createPostponeReason(route, expression) {
      return `Route ${route} needs to bail out of prerendering at this point because it used ${expression}. React throws this special object to indicate where. It should not be caught by your own try/catch. Learn more: https://nextjs.org/docs/messages/ppr-caught-error`;
    }
    function isDynamicPostpone(err) {
      if (typeof err === "object" && err !== null && typeof err.message === "string") {
        return isDynamicPostponeReason(err.message);
      }
      return false;
    }
    function isDynamicPostponeReason(reason) {
      return reason.includes("needs to bail out of prerendering at this point because it used") && reason.includes("Learn more: https://nextjs.org/docs/messages/ppr-caught-error");
    }
    if (isDynamicPostponeReason(createPostponeReason("%%%", "^^^")) === false) {
      throw Object.defineProperty(new Error("Invariant: isDynamicPostpone misidentified a postpone reason. This is a bug in Next.js"), "__NEXT_ERROR_CODE", {
        value: "E296",
        enumerable: false,
        configurable: true
      });
    }
    var NEXT_PRERENDER_INTERRUPTED = "NEXT_PRERENDER_INTERRUPTED";
    function createPrerenderInterruptedError(message) {
      const error = Object.defineProperty(new Error(message), "__NEXT_ERROR_CODE", {
        value: "E394",
        enumerable: false,
        configurable: true
      });
      error.digest = NEXT_PRERENDER_INTERRUPTED;
      return error;
    }
    function isPrerenderInterruptedError(error) {
      return typeof error === "object" && error !== null && error.digest === NEXT_PRERENDER_INTERRUPTED && "name" in error && "message" in error && error instanceof Error;
    }
    function accessedDynamicData(dynamicAccesses) {
      return dynamicAccesses.length > 0;
    }
    function consumeDynamicAccess(serverDynamic, clientDynamic) {
      serverDynamic.dynamicAccesses.push(...clientDynamic.dynamicAccesses);
      return serverDynamic.dynamicAccesses;
    }
    function formatDynamicAPIAccesses(dynamicAccesses) {
      return dynamicAccesses.filter((access) => typeof access.stack === "string" && access.stack.length > 0).map(({ expression, stack }) => {
        stack = stack.split("\n").slice(4).filter((line) => {
          if (line.includes("node_modules/next/")) {
            return false;
          }
          if (line.includes(" (<anonymous>)")) {
            return false;
          }
          if (line.includes(" (node:")) {
            return false;
          }
          return true;
        }).join("\n");
        return `Dynamic API Usage Debug - ${expression}:
${stack}`;
      });
    }
    function assertPostpone() {
      if (!hasPostpone) {
        throw Object.defineProperty(new Error(`Invariant: React.unstable_postpone is not defined. This suggests the wrong version of React was loaded. This is a bug in Next.js`), "__NEXT_ERROR_CODE", {
          value: "E224",
          enumerable: false,
          configurable: true
        });
      }
    }
    function createRenderInBrowserAbortSignal() {
      const controller = new AbortController();
      controller.abort(Object.defineProperty(new _bailouttocsr.BailoutToCSRError("Render in Browser"), "__NEXT_ERROR_CODE", {
        value: "E721",
        enumerable: false,
        configurable: true
      }));
      return controller.signal;
    }
    function createHangingInputAbortSignal(workUnitStore) {
      switch (workUnitStore.type) {
        case "prerender":
        case "prerender-runtime":
          const controller = new AbortController();
          if (workUnitStore.cacheSignal) {
            workUnitStore.cacheSignal.inputReady().then(() => {
              controller.abort();
            });
          } else {
            const runtimeStagePromise = (0, _workunitasyncstorageexternal.getRuntimeStagePromise)(workUnitStore);
            if (runtimeStagePromise) {
              runtimeStagePromise.then(() => (0, _scheduler.scheduleOnNextTick)(() => controller.abort()));
            } else {
              (0, _scheduler.scheduleOnNextTick)(() => controller.abort());
            }
          }
          return controller.signal;
        case "prerender-client":
        case "prerender-ppr":
        case "prerender-legacy":
        case "request":
        case "cache":
        case "private-cache":
        case "unstable-cache":
          return void 0;
        default:
          workUnitStore;
      }
    }
    function annotateDynamicAccess(expression, prerenderStore) {
      const dynamicTracking = prerenderStore.dynamicTracking;
      if (dynamicTracking) {
        dynamicTracking.dynamicAccesses.push({
          stack: dynamicTracking.isDebugDynamicAccesses ? new Error().stack : void 0,
          expression
        });
      }
    }
    function useDynamicRouteParams(expression) {
      const workStore = _workasyncstorageexternal.workAsyncStorage.getStore();
      const workUnitStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      if (workStore && workUnitStore) {
        switch (workUnitStore.type) {
          case "prerender-client":
          case "prerender": {
            const fallbackParams = workUnitStore.fallbackRouteParams;
            if (fallbackParams && fallbackParams.size > 0) {
              _react.default.use((0, _dynamicrenderingutils.makeHangingPromise)(workUnitStore.renderSignal, workStore.route, expression));
            }
            break;
          }
          case "prerender-ppr": {
            const fallbackParams = workUnitStore.fallbackRouteParams;
            if (fallbackParams && fallbackParams.size > 0) {
              return postponeWithTracking(workStore.route, expression, workUnitStore.dynamicTracking);
            }
            break;
          }
          case "prerender-runtime":
            throw Object.defineProperty(new _invarianterror.InvariantError(`\`${expression}\` was called during a runtime prerender. Next.js should be preventing ${expression} from being included in server components statically, but did not in this case.`), "__NEXT_ERROR_CODE", {
              value: "E771",
              enumerable: false,
              configurable: true
            });
          case "cache":
          case "private-cache":
            throw Object.defineProperty(new _invarianterror.InvariantError(`\`${expression}\` was called inside a cache scope. Next.js should be preventing ${expression} from being included in server components statically, but did not in this case.`), "__NEXT_ERROR_CODE", {
              value: "E745",
              enumerable: false,
              configurable: true
            });
          case "prerender-legacy":
          case "request":
          case "unstable-cache":
            break;
          default:
            workUnitStore;
        }
      }
    }
    var hasSuspenseRegex = /\n\s+at Suspense \(<anonymous>\)/;
    var bodyAndImplicitTags = "body|div|main|section|article|aside|header|footer|nav|form|p|span|h1|h2|h3|h4|h5|h6";
    var hasSuspenseBeforeRootLayoutWithoutBodyOrImplicitBodyRegex = new RegExp(`\\n\\s+at Suspense \\(<anonymous>\\)(?:(?!\\n\\s+at (?:${bodyAndImplicitTags}) \\(<anonymous>\\))[\\s\\S])*?\\n\\s+at ${_boundaryconstants.ROOT_LAYOUT_BOUNDARY_NAME} \\([^\\n]*\\)`);
    var hasMetadataRegex = new RegExp(`\\n\\s+at ${_boundaryconstants.METADATA_BOUNDARY_NAME}[\\n\\s]`);
    var hasViewportRegex = new RegExp(`\\n\\s+at ${_boundaryconstants.VIEWPORT_BOUNDARY_NAME}[\\n\\s]`);
    var hasOutletRegex = new RegExp(`\\n\\s+at ${_boundaryconstants.OUTLET_BOUNDARY_NAME}[\\n\\s]`);
    function trackAllowedDynamicAccess(workStore, componentStack, dynamicValidation, clientDynamic) {
      if (hasOutletRegex.test(componentStack)) {
        return;
      } else if (hasMetadataRegex.test(componentStack)) {
        dynamicValidation.hasDynamicMetadata = true;
        return;
      } else if (hasViewportRegex.test(componentStack)) {
        dynamicValidation.hasDynamicViewport = true;
        return;
      } else if (hasSuspenseBeforeRootLayoutWithoutBodyOrImplicitBodyRegex.test(componentStack)) {
        dynamicValidation.hasAllowedDynamic = true;
        dynamicValidation.hasSuspenseAboveBody = true;
        return;
      } else if (hasSuspenseRegex.test(componentStack)) {
        dynamicValidation.hasAllowedDynamic = true;
        return;
      } else if (clientDynamic.syncDynamicErrorWithStack) {
        dynamicValidation.dynamicErrors.push(clientDynamic.syncDynamicErrorWithStack);
        return;
      } else {
        const message = `Route "${workStore.route}": A component accessed data, headers, params, searchParams, or a short-lived cache without a Suspense boundary nor a "use cache" above it. See more info: https://nextjs.org/docs/messages/next-prerender-missing-suspense`;
        const error = createErrorWithComponentOrOwnerStack(message, componentStack);
        dynamicValidation.dynamicErrors.push(error);
        return;
      }
    }
    function createErrorWithComponentOrOwnerStack(message, componentStack) {
      const ownerStack = process.env.NODE_ENV !== "production" && _react.default.captureOwnerStack ? _react.default.captureOwnerStack() : null;
      const error = Object.defineProperty(new Error(message), "__NEXT_ERROR_CODE", {
        value: "E394",
        enumerable: false,
        configurable: true
      });
      error.stack = error.name + ": " + message + (ownerStack ?? componentStack);
      return error;
    }
    var PreludeState = /* @__PURE__ */ (function(PreludeState2) {
      PreludeState2[PreludeState2["Full"] = 0] = "Full";
      PreludeState2[PreludeState2["Empty"] = 1] = "Empty";
      PreludeState2[PreludeState2["Errored"] = 2] = "Errored";
      return PreludeState2;
    })({});
    function logDisallowedDynamicError(workStore, error) {
      console.error(error);
      if (!workStore.dev) {
        if (workStore.hasReadableErrorStacks) {
          console.error(`To get a more detailed stack trace and pinpoint the issue, start the app in development mode by running \`next dev\`, then open "${workStore.route}" in your browser to investigate the error.`);
        } else {
          console.error(`To get a more detailed stack trace and pinpoint the issue, try one of the following:
  - Start the app in development mode by running \`next dev\`, then open "${workStore.route}" in your browser to investigate the error.
  - Rerun the production build with \`next build --debug-prerender\` to generate better stack traces.`);
        }
      }
    }
    function throwIfDisallowedDynamic(workStore, prelude, dynamicValidation, serverDynamic) {
      if (prelude !== 0) {
        if (dynamicValidation.hasSuspenseAboveBody) {
          return;
        }
        if (serverDynamic.syncDynamicErrorWithStack) {
          logDisallowedDynamicError(workStore, serverDynamic.syncDynamicErrorWithStack);
          throw new _staticgenerationbailout.StaticGenBailoutError();
        }
        const dynamicErrors = dynamicValidation.dynamicErrors;
        if (dynamicErrors.length > 0) {
          for (let i = 0; i < dynamicErrors.length; i++) {
            logDisallowedDynamicError(workStore, dynamicErrors[i]);
          }
          throw new _staticgenerationbailout.StaticGenBailoutError();
        }
        if (dynamicValidation.hasDynamicViewport) {
          console.error(`Route "${workStore.route}" has a \`generateViewport\` that depends on Request data (\`cookies()\`, etc...) or uncached external data (\`fetch(...)\`, etc...) without explicitly allowing fully dynamic rendering. See more info here: https://nextjs.org/docs/messages/next-prerender-dynamic-viewport`);
          throw new _staticgenerationbailout.StaticGenBailoutError();
        }
        if (prelude === 1) {
          console.error(`Route "${workStore.route}" did not produce a static shell and Next.js was unable to determine a reason. This is a bug in Next.js.`);
          throw new _staticgenerationbailout.StaticGenBailoutError();
        }
      } else {
        if (dynamicValidation.hasAllowedDynamic === false && dynamicValidation.hasDynamicMetadata) {
          console.error(`Route "${workStore.route}" has a \`generateMetadata\` that depends on Request data (\`cookies()\`, etc...) or uncached external data (\`fetch(...)\`, etc...) when the rest of the route does not. See more info here: https://nextjs.org/docs/messages/next-prerender-dynamic-metadata`);
          throw new _staticgenerationbailout.StaticGenBailoutError();
        }
      }
    }
    function delayUntilRuntimeStage(prerenderStore, result) {
      if (prerenderStore.runtimeStagePromise) {
        return prerenderStore.runtimeStagePromise.then(() => result);
      }
      return result;
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/create-deduped-by-callsite-server-error-logger.js
var require_create_deduped_by_callsite_server_error_logger = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/create-deduped-by-callsite-server-error-logger.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "createDedupedByCallsiteServerErrorLoggerDev", {
      enumerable: true,
      get: function() {
        return createDedupedByCallsiteServerErrorLoggerDev;
      }
    });
    var _react = /* @__PURE__ */ _interop_require_wildcard(require_react());
    function _getRequireWildcardCache(nodeInterop) {
      if (typeof WeakMap !== "function") return null;
      var cacheBabelInterop = /* @__PURE__ */ new WeakMap();
      var cacheNodeInterop = /* @__PURE__ */ new WeakMap();
      return (_getRequireWildcardCache = function(nodeInterop2) {
        return nodeInterop2 ? cacheNodeInterop : cacheBabelInterop;
      })(nodeInterop);
    }
    function _interop_require_wildcard(obj, nodeInterop) {
      if (!nodeInterop && obj && obj.__esModule) {
        return obj;
      }
      if (obj === null || typeof obj !== "object" && typeof obj !== "function") {
        return {
          default: obj
        };
      }
      var cache2 = _getRequireWildcardCache(nodeInterop);
      if (cache2 && cache2.has(obj)) {
        return cache2.get(obj);
      }
      var newObj = {
        __proto__: null
      };
      var hasPropertyDescriptor = Object.defineProperty && Object.getOwnPropertyDescriptor;
      for (var key in obj) {
        if (key !== "default" && Object.prototype.hasOwnProperty.call(obj, key)) {
          var desc = hasPropertyDescriptor ? Object.getOwnPropertyDescriptor(obj, key) : null;
          if (desc && (desc.get || desc.set)) {
            Object.defineProperty(newObj, key, desc);
          } else {
            newObj[key] = obj[key];
          }
        }
      }
      newObj.default = obj;
      if (cache2) {
        cache2.set(obj, newObj);
      }
      return newObj;
    }
    var errorRef = {
      current: null
    };
    var cache = typeof _react.cache === "function" ? _react.cache : (fn) => fn;
    var logErrorOrWarn = process.env.__NEXT_CACHE_COMPONENTS ? console.error : console.warn;
    var flushCurrentErrorIfNew = cache(
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- cache key
      (key) => {
        try {
          logErrorOrWarn(errorRef.current);
        } finally {
          errorRef.current = null;
        }
      }
    );
    function createDedupedByCallsiteServerErrorLoggerDev(getMessage) {
      return function logDedupedError(...args) {
        const message = getMessage(...args);
        if (process.env.NODE_ENV !== "production") {
          var _stack;
          const callStackFrames = (_stack = new Error().stack) == null ? void 0 : _stack.split("\n");
          if (callStackFrames === void 0 || callStackFrames.length < 4) {
            logErrorOrWarn(message);
          } else {
            const key = callStackFrames[4];
            errorRef.current = message;
            flushCurrentErrorIfNew(key);
          }
        } else {
          logErrorOrWarn(message);
        }
      };
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/after-task-async-storage-instance.js
var require_after_task_async_storage_instance = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/after-task-async-storage-instance.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "afterTaskAsyncStorageInstance", {
      enumerable: true,
      get: function() {
        return afterTaskAsyncStorageInstance;
      }
    });
    var _asynclocalstorage = require_async_local_storage();
    var afterTaskAsyncStorageInstance = (0, _asynclocalstorage.createAsyncLocalStorage)();
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/after-task-async-storage.external.js
var require_after_task_async_storage_external = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/app-render/after-task-async-storage.external.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "afterTaskAsyncStorage", {
      enumerable: true,
      get: function() {
        return _aftertaskasyncstorageinstance.afterTaskAsyncStorageInstance;
      }
    });
    var _aftertaskasyncstorageinstance = require_after_task_async_storage_instance();
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/request/utils.js
var require_utils = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/request/utils.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      isRequestAPICallableInsideAfter: function() {
        return isRequestAPICallableInsideAfter;
      },
      throwForSearchParamsAccessInUseCache: function() {
        return throwForSearchParamsAccessInUseCache;
      },
      throwWithStaticGenerationBailoutError: function() {
        return throwWithStaticGenerationBailoutError;
      },
      throwWithStaticGenerationBailoutErrorWithDynamicError: function() {
        return throwWithStaticGenerationBailoutErrorWithDynamicError;
      }
    });
    var _staticgenerationbailout = require_static_generation_bailout();
    var _aftertaskasyncstorageexternal = require_after_task_async_storage_external();
    function throwWithStaticGenerationBailoutError(route, expression) {
      throw Object.defineProperty(new _staticgenerationbailout.StaticGenBailoutError(`Route ${route} couldn't be rendered statically because it used ${expression}. See more info here: https://nextjs.org/docs/app/building-your-application/rendering/static-and-dynamic#dynamic-rendering`), "__NEXT_ERROR_CODE", {
        value: "E576",
        enumerable: false,
        configurable: true
      });
    }
    function throwWithStaticGenerationBailoutErrorWithDynamicError(route, expression) {
      throw Object.defineProperty(new _staticgenerationbailout.StaticGenBailoutError(`Route ${route} with \`dynamic = "error"\` couldn't be rendered statically because it used ${expression}. See more info here: https://nextjs.org/docs/app/building-your-application/rendering/static-and-dynamic#dynamic-rendering`), "__NEXT_ERROR_CODE", {
        value: "E543",
        enumerable: false,
        configurable: true
      });
    }
    function throwForSearchParamsAccessInUseCache(workStore, constructorOpt) {
      const error = Object.defineProperty(new Error(`Route ${workStore.route} used "searchParams" inside "use cache". Accessing dynamic request data inside a cache scope is not supported. If you need some search params inside a cached function await "searchParams" outside of the cached function and pass only the required search params as arguments to the cached function. See more info here: https://nextjs.org/docs/messages/next-request-in-use-cache`), "__NEXT_ERROR_CODE", {
        value: "E779",
        enumerable: false,
        configurable: true
      });
      Error.captureStackTrace(error, constructorOpt);
      workStore.invalidDynamicUsageError ??= error;
      throw error;
    }
    function isRequestAPICallableInsideAfter() {
      const afterTaskStore = _aftertaskasyncstorageexternal.afterTaskAsyncStorage.getStore();
      return (afterTaskStore == null ? void 0 : afterTaskStore.rootTaskSpawnPhase) === "action";
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/request/cookies.js
var require_cookies3 = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/request/cookies.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "cookies", {
      enumerable: true,
      get: function() {
        return cookies2;
      }
    });
    var _requestcookies = require_request_cookies();
    var _cookies = require_cookies2();
    var _workasyncstorageexternal = require_work_async_storage_external();
    var _workunitasyncstorageexternal = require_work_unit_async_storage_external();
    var _dynamicrendering = require_dynamic_rendering();
    var _staticgenerationbailout = require_static_generation_bailout();
    var _dynamicrenderingutils = require_dynamic_rendering_utils();
    var _creatededupedbycallsiteservererrorlogger = require_create_deduped_by_callsite_server_error_logger();
    var _utils = require_utils();
    var _invarianterror = require_invariant_error();
    var _reflect = require_reflect();
    function cookies2() {
      const callingExpression = "cookies";
      const workStore = _workasyncstorageexternal.workAsyncStorage.getStore();
      const workUnitStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      if (workStore) {
        if (workUnitStore && workUnitStore.phase === "after" && !(0, _utils.isRequestAPICallableInsideAfter)()) {
          throw Object.defineProperty(new Error(
            // TODO(after): clarify that this only applies to pages?
            `Route ${workStore.route} used "cookies" inside "after(...)". This is not supported. If you need this data inside an "after" callback, use "cookies" outside of the callback. See more info here: https://nextjs.org/docs/canary/app/api-reference/functions/after`
          ), "__NEXT_ERROR_CODE", {
            value: "E88",
            enumerable: false,
            configurable: true
          });
        }
        if (workStore.forceStatic) {
          const underlyingCookies = createEmptyCookies();
          return makeUntrackedExoticCookies(underlyingCookies);
        }
        if (workStore.dynamicShouldError) {
          throw Object.defineProperty(new _staticgenerationbailout.StaticGenBailoutError(`Route ${workStore.route} with \`dynamic = "error"\` couldn't be rendered statically because it used \`cookies\`. See more info here: https://nextjs.org/docs/app/building-your-application/rendering/static-and-dynamic#dynamic-rendering`), "__NEXT_ERROR_CODE", {
            value: "E549",
            enumerable: false,
            configurable: true
          });
        }
        if (workUnitStore) {
          switch (workUnitStore.type) {
            case "cache":
              const error = Object.defineProperty(new Error(`Route ${workStore.route} used "cookies" inside "use cache". Accessing Dynamic data sources inside a cache scope is not supported. If you need this data inside a cached function use "cookies" outside of the cached function and pass the required dynamic data in as an argument. See more info here: https://nextjs.org/docs/messages/next-request-in-use-cache`), "__NEXT_ERROR_CODE", {
                value: "E398",
                enumerable: false,
                configurable: true
              });
              Error.captureStackTrace(error, cookies2);
              workStore.invalidDynamicUsageError ??= error;
              throw error;
            case "unstable-cache":
              throw Object.defineProperty(new Error(`Route ${workStore.route} used "cookies" inside a function cached with "unstable_cache(...)". Accessing Dynamic data sources inside a cache scope is not supported. If you need this data inside a cached function use "cookies" outside of the cached function and pass the required dynamic data in as an argument. See more info here: https://nextjs.org/docs/app/api-reference/functions/unstable_cache`), "__NEXT_ERROR_CODE", {
                value: "E157",
                enumerable: false,
                configurable: true
              });
            case "prerender":
              return makeHangingCookies(workStore, workUnitStore);
            case "prerender-client":
              const exportName = "`cookies`";
              throw Object.defineProperty(new _invarianterror.InvariantError(`${exportName} must not be used within a client component. Next.js should be preventing ${exportName} from being included in client components statically, but did not in this case.`), "__NEXT_ERROR_CODE", {
                value: "E693",
                enumerable: false,
                configurable: true
              });
            case "prerender-ppr":
              return (0, _dynamicrendering.postponeWithTracking)(workStore.route, callingExpression, workUnitStore.dynamicTracking);
            case "prerender-legacy":
              return (0, _dynamicrendering.throwToInterruptStaticGeneration)(callingExpression, workStore, workUnitStore);
            case "prerender-runtime":
              return (0, _dynamicrendering.delayUntilRuntimeStage)(workUnitStore, makeUntrackedCookies(workUnitStore.cookies));
            case "private-cache":
              if (process.env.__NEXT_CACHE_COMPONENTS) {
                return makeUntrackedCookies(workUnitStore.cookies);
              }
              return makeUntrackedExoticCookies(workUnitStore.cookies);
            case "request":
              (0, _dynamicrendering.trackDynamicDataInDynamicRender)(workUnitStore);
              let underlyingCookies;
              if ((0, _requestcookies.areCookiesMutableInCurrentPhase)(workUnitStore)) {
                underlyingCookies = workUnitStore.userspaceMutableCookies;
              } else {
                underlyingCookies = workUnitStore.cookies;
              }
              if (process.env.NODE_ENV === "development") {
                if (process.env.__NEXT_CACHE_COMPONENTS) {
                  return makeUntrackedCookiesWithDevWarnings(underlyingCookies, workStore == null ? void 0 : workStore.route);
                }
                return makeUntrackedExoticCookiesWithDevWarnings(underlyingCookies, workStore == null ? void 0 : workStore.route);
              } else {
                if (process.env.__NEXT_CACHE_COMPONENTS) {
                  return makeUntrackedCookies(underlyingCookies);
                }
                return makeUntrackedExoticCookies(underlyingCookies);
              }
            default:
              workUnitStore;
          }
        }
      }
      (0, _workunitasyncstorageexternal.throwForMissingRequestStore)(callingExpression);
    }
    function createEmptyCookies() {
      return _requestcookies.RequestCookiesAdapter.seal(new _cookies.RequestCookies(new Headers({})));
    }
    var CachedCookies = /* @__PURE__ */ new WeakMap();
    function makeHangingCookies(workStore, prerenderStore) {
      const cachedPromise = CachedCookies.get(prerenderStore);
      if (cachedPromise) {
        return cachedPromise;
      }
      const promise = (0, _dynamicrenderingutils.makeHangingPromise)(prerenderStore.renderSignal, workStore.route, "`cookies()`");
      CachedCookies.set(prerenderStore, promise);
      return promise;
    }
    function makeUntrackedCookies(underlyingCookies) {
      const cachedCookies = CachedCookies.get(underlyingCookies);
      if (cachedCookies) {
        return cachedCookies;
      }
      const promise = Promise.resolve(underlyingCookies);
      CachedCookies.set(underlyingCookies, promise);
      return promise;
    }
    function makeUntrackedExoticCookies(underlyingCookies) {
      const cachedCookies = CachedCookies.get(underlyingCookies);
      if (cachedCookies) {
        return cachedCookies;
      }
      const promise = Promise.resolve(underlyingCookies);
      CachedCookies.set(underlyingCookies, promise);
      Object.defineProperties(promise, {
        [Symbol.iterator]: {
          value: underlyingCookies[Symbol.iterator] ? underlyingCookies[Symbol.iterator].bind(underlyingCookies) : (
            // We should remove this and unify our cookies types. We could just let this continue to throw lazily
            // but that's already a hard thing to debug so we may as well implement it consistently. The biggest problem with
            // implementing this in this way is the underlying cookie type is a ResponseCookie and not a RequestCookie and so it
            // has extra properties not available on RequestCookie instances.
            polyfilledResponseCookiesIterator.bind(underlyingCookies)
          )
        },
        size: {
          get() {
            return underlyingCookies.size;
          }
        },
        get: {
          value: underlyingCookies.get.bind(underlyingCookies)
        },
        getAll: {
          value: underlyingCookies.getAll.bind(underlyingCookies)
        },
        has: {
          value: underlyingCookies.has.bind(underlyingCookies)
        },
        set: {
          value: underlyingCookies.set.bind(underlyingCookies)
        },
        delete: {
          value: underlyingCookies.delete.bind(underlyingCookies)
        },
        clear: {
          value: (
            // @ts-expect-error clear is defined in RequestCookies implementation but not in the type
            typeof underlyingCookies.clear === "function" ? underlyingCookies.clear.bind(underlyingCookies) : (
              // We should remove this and unify our cookies types. We could just let this continue to throw lazily
              // but that's already a hard thing to debug so we may as well implement it consistently. The biggest problem with
              // implementing this in this way is the underlying cookie type is a ResponseCookie and not a RequestCookie and so it
              // has extra properties not available on RequestCookie instances.
              polyfilledResponseCookiesClear.bind(underlyingCookies, promise)
            )
          )
        },
        toString: {
          value: underlyingCookies.toString.bind(underlyingCookies)
        }
      });
      return promise;
    }
    function makeUntrackedExoticCookiesWithDevWarnings(underlyingCookies, route) {
      const cachedCookies = CachedCookies.get(underlyingCookies);
      if (cachedCookies) {
        return cachedCookies;
      }
      const promise = (0, _dynamicrenderingutils.makeDevtoolsIOAwarePromise)(underlyingCookies);
      CachedCookies.set(underlyingCookies, promise);
      Object.defineProperties(promise, {
        [Symbol.iterator]: {
          value: function() {
            const expression = "`...cookies()` or similar iteration";
            syncIODev(route, expression);
            return underlyingCookies[Symbol.iterator] ? underlyingCookies[Symbol.iterator].apply(underlyingCookies, arguments) : (
              // We should remove this and unify our cookies types. We could just let this continue to throw lazily
              // but that's already a hard thing to debug so we may as well implement it consistently. The biggest problem with
              // implementing this in this way is the underlying cookie type is a ResponseCookie and not a RequestCookie and so it
              // has extra properties not available on RequestCookie instances.
              polyfilledResponseCookiesIterator.call(underlyingCookies)
            );
          },
          writable: false
        },
        size: {
          get() {
            const expression = "`cookies().size`";
            syncIODev(route, expression);
            return underlyingCookies.size;
          }
        },
        get: {
          value: function get() {
            let expression;
            if (arguments.length === 0) {
              expression = "`cookies().get()`";
            } else {
              expression = `\`cookies().get(${describeNameArg(arguments[0])})\``;
            }
            syncIODev(route, expression);
            return underlyingCookies.get.apply(underlyingCookies, arguments);
          },
          writable: false
        },
        getAll: {
          value: function getAll() {
            let expression;
            if (arguments.length === 0) {
              expression = "`cookies().getAll()`";
            } else {
              expression = `\`cookies().getAll(${describeNameArg(arguments[0])})\``;
            }
            syncIODev(route, expression);
            return underlyingCookies.getAll.apply(underlyingCookies, arguments);
          },
          writable: false
        },
        has: {
          value: function get() {
            let expression;
            if (arguments.length === 0) {
              expression = "`cookies().has()`";
            } else {
              expression = `\`cookies().has(${describeNameArg(arguments[0])})\``;
            }
            syncIODev(route, expression);
            return underlyingCookies.has.apply(underlyingCookies, arguments);
          },
          writable: false
        },
        set: {
          value: function set() {
            let expression;
            if (arguments.length === 0) {
              expression = "`cookies().set()`";
            } else {
              const arg = arguments[0];
              if (arg) {
                expression = `\`cookies().set(${describeNameArg(arg)}, ...)\``;
              } else {
                expression = "`cookies().set(...)`";
              }
            }
            syncIODev(route, expression);
            return underlyingCookies.set.apply(underlyingCookies, arguments);
          },
          writable: false
        },
        delete: {
          value: function() {
            let expression;
            if (arguments.length === 0) {
              expression = "`cookies().delete()`";
            } else if (arguments.length === 1) {
              expression = `\`cookies().delete(${describeNameArg(arguments[0])})\``;
            } else {
              expression = `\`cookies().delete(${describeNameArg(arguments[0])}, ...)\``;
            }
            syncIODev(route, expression);
            return underlyingCookies.delete.apply(underlyingCookies, arguments);
          },
          writable: false
        },
        clear: {
          value: function clear() {
            const expression = "`cookies().clear()`";
            syncIODev(route, expression);
            return typeof underlyingCookies.clear === "function" ? underlyingCookies.clear.apply(underlyingCookies, arguments) : (
              // We should remove this and unify our cookies types. We could just let this continue to throw lazily
              // but that's already a hard thing to debug so we may as well implement it consistently. The biggest problem with
              // implementing this in this way is the underlying cookie type is a ResponseCookie and not a RequestCookie and so it
              // has extra properties not available on RequestCookie instances.
              polyfilledResponseCookiesClear.call(underlyingCookies, promise)
            );
          },
          writable: false
        },
        toString: {
          value: function toString() {
            const expression = "`cookies().toString()` or implicit casting";
            syncIODev(route, expression);
            return underlyingCookies.toString.apply(underlyingCookies, arguments);
          },
          writable: false
        }
      });
      return promise;
    }
    function makeUntrackedCookiesWithDevWarnings(underlyingCookies, route) {
      const cachedCookies = CachedCookies.get(underlyingCookies);
      if (cachedCookies) {
        return cachedCookies;
      }
      const promise = (0, _dynamicrenderingutils.makeDevtoolsIOAwarePromise)(underlyingCookies);
      const proxiedPromise = new Proxy(promise, {
        get(target, prop, receiver) {
          switch (prop) {
            case Symbol.iterator: {
              warnForSyncAccess(route, "`...cookies()` or similar iteration");
              break;
            }
            case "size":
            case "get":
            case "getAll":
            case "has":
            case "set":
            case "delete":
            case "clear":
            case "toString": {
              warnForSyncAccess(route, `\`cookies().${prop}\``);
              break;
            }
            default: {
            }
          }
          return _reflect.ReflectAdapter.get(target, prop, receiver);
        }
      });
      CachedCookies.set(underlyingCookies, proxiedPromise);
      return proxiedPromise;
    }
    function describeNameArg(arg) {
      return typeof arg === "object" && arg !== null && typeof arg.name === "string" ? `'${arg.name}'` : typeof arg === "string" ? `'${arg}'` : "...";
    }
    function syncIODev(route, expression) {
      const workUnitStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      if (workUnitStore) {
        switch (workUnitStore.type) {
          case "request":
            if (workUnitStore.prerenderPhase === true) {
              (0, _dynamicrendering.trackSynchronousRequestDataAccessInDev)(workUnitStore);
            }
            break;
          case "prerender":
          case "prerender-client":
          case "prerender-runtime":
          case "prerender-ppr":
          case "prerender-legacy":
          case "cache":
          case "private-cache":
          case "unstable-cache":
            break;
          default:
            workUnitStore;
        }
      }
      warnForSyncAccess(route, expression);
    }
    var warnForSyncAccess = (0, _creatededupedbycallsiteservererrorlogger.createDedupedByCallsiteServerErrorLoggerDev)(createCookiesAccessError);
    function createCookiesAccessError(route, expression) {
      const prefix = route ? `Route "${route}" ` : "This route ";
      return Object.defineProperty(new Error(`${prefix}used ${expression}. \`cookies()\` should be awaited before using its value. Learn more: https://nextjs.org/docs/messages/sync-dynamic-apis`), "__NEXT_ERROR_CODE", {
        value: "E223",
        enumerable: false,
        configurable: true
      });
    }
    function polyfilledResponseCookiesIterator() {
      return this.getAll().map((c) => [
        c.name,
        c
      ]).values();
    }
    function polyfilledResponseCookiesClear(returnable) {
      for (const cookie of this.getAll()) {
        this.delete(cookie.name);
      }
      return returnable;
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/web/spec-extension/adapters/headers.js
var require_headers = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/web/spec-extension/adapters/headers.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    function _export(target, all) {
      for (var name in all) Object.defineProperty(target, name, {
        enumerable: true,
        get: all[name]
      });
    }
    _export(exports2, {
      HeadersAdapter: function() {
        return HeadersAdapter;
      },
      ReadonlyHeadersError: function() {
        return ReadonlyHeadersError;
      }
    });
    var _reflect = require_reflect();
    var ReadonlyHeadersError = class _ReadonlyHeadersError extends Error {
      constructor() {
        super("Headers cannot be modified. Read more: https://nextjs.org/docs/app/api-reference/functions/headers");
      }
      static callable() {
        throw new _ReadonlyHeadersError();
      }
    };
    var HeadersAdapter = class _HeadersAdapter extends Headers {
      constructor(headers) {
        super();
        this.headers = new Proxy(headers, {
          get(target, prop, receiver) {
            if (typeof prop === "symbol") {
              return _reflect.ReflectAdapter.get(target, prop, receiver);
            }
            const lowercased = prop.toLowerCase();
            const original = Object.keys(headers).find((o) => o.toLowerCase() === lowercased);
            if (typeof original === "undefined") return;
            return _reflect.ReflectAdapter.get(target, original, receiver);
          },
          set(target, prop, value, receiver) {
            if (typeof prop === "symbol") {
              return _reflect.ReflectAdapter.set(target, prop, value, receiver);
            }
            const lowercased = prop.toLowerCase();
            const original = Object.keys(headers).find((o) => o.toLowerCase() === lowercased);
            return _reflect.ReflectAdapter.set(target, original ?? prop, value, receiver);
          },
          has(target, prop) {
            if (typeof prop === "symbol") return _reflect.ReflectAdapter.has(target, prop);
            const lowercased = prop.toLowerCase();
            const original = Object.keys(headers).find((o) => o.toLowerCase() === lowercased);
            if (typeof original === "undefined") return false;
            return _reflect.ReflectAdapter.has(target, original);
          },
          deleteProperty(target, prop) {
            if (typeof prop === "symbol") return _reflect.ReflectAdapter.deleteProperty(target, prop);
            const lowercased = prop.toLowerCase();
            const original = Object.keys(headers).find((o) => o.toLowerCase() === lowercased);
            if (typeof original === "undefined") return true;
            return _reflect.ReflectAdapter.deleteProperty(target, original);
          }
        });
      }
      /**
      * Seals a Headers instance to prevent modification by throwing an error when
      * any mutating method is called.
      */
      static seal(headers) {
        return new Proxy(headers, {
          get(target, prop, receiver) {
            switch (prop) {
              case "append":
              case "delete":
              case "set":
                return ReadonlyHeadersError.callable;
              default:
                return _reflect.ReflectAdapter.get(target, prop, receiver);
            }
          }
        });
      }
      /**
      * Merges a header value into a string. This stores multiple values as an
      * array, so we need to merge them into a string.
      *
      * @param value a header value
      * @returns a merged header value (a string)
      */
      merge(value) {
        if (Array.isArray(value)) return value.join(", ");
        return value;
      }
      /**
      * Creates a Headers instance from a plain object or a Headers instance.
      *
      * @param headers a plain object or a Headers instance
      * @returns a headers instance
      */
      static from(headers) {
        if (headers instanceof Headers) return headers;
        return new _HeadersAdapter(headers);
      }
      append(name, value) {
        const existing = this.headers[name];
        if (typeof existing === "string") {
          this.headers[name] = [
            existing,
            value
          ];
        } else if (Array.isArray(existing)) {
          existing.push(value);
        } else {
          this.headers[name] = value;
        }
      }
      delete(name) {
        delete this.headers[name];
      }
      get(name) {
        const value = this.headers[name];
        if (typeof value !== "undefined") return this.merge(value);
        return null;
      }
      has(name) {
        return typeof this.headers[name] !== "undefined";
      }
      set(name, value) {
        this.headers[name] = value;
      }
      forEach(callbackfn, thisArg) {
        for (const [name, value] of this.entries()) {
          callbackfn.call(thisArg, value, name, this);
        }
      }
      *entries() {
        for (const key of Object.keys(this.headers)) {
          const name = key.toLowerCase();
          const value = this.get(name);
          yield [
            name,
            value
          ];
        }
      }
      *keys() {
        for (const key of Object.keys(this.headers)) {
          const name = key.toLowerCase();
          yield name;
        }
      }
      *values() {
        for (const key of Object.keys(this.headers)) {
          const value = this.get(key);
          yield value;
        }
      }
      [Symbol.iterator]() {
        return this.entries();
      }
    };
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/request/headers.js
var require_headers2 = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/request/headers.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "headers", {
      enumerable: true,
      get: function() {
        return headers;
      }
    });
    var _headers = require_headers();
    var _workasyncstorageexternal = require_work_async_storage_external();
    var _workunitasyncstorageexternal = require_work_unit_async_storage_external();
    var _dynamicrendering = require_dynamic_rendering();
    var _staticgenerationbailout = require_static_generation_bailout();
    var _dynamicrenderingutils = require_dynamic_rendering_utils();
    var _creatededupedbycallsiteservererrorlogger = require_create_deduped_by_callsite_server_error_logger();
    var _utils = require_utils();
    var _invarianterror = require_invariant_error();
    var _reflect = require_reflect();
    function headers() {
      const callingExpression = "headers";
      const workStore = _workasyncstorageexternal.workAsyncStorage.getStore();
      const workUnitStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      if (workStore) {
        if (workUnitStore && workUnitStore.phase === "after" && !(0, _utils.isRequestAPICallableInsideAfter)()) {
          throw Object.defineProperty(new Error(`Route ${workStore.route} used "headers" inside "after(...)". This is not supported. If you need this data inside an "after" callback, use "headers" outside of the callback. See more info here: https://nextjs.org/docs/canary/app/api-reference/functions/after`), "__NEXT_ERROR_CODE", {
            value: "E367",
            enumerable: false,
            configurable: true
          });
        }
        if (workStore.forceStatic) {
          const underlyingHeaders = _headers.HeadersAdapter.seal(new Headers({}));
          return makeUntrackedExoticHeaders(underlyingHeaders);
        }
        if (workUnitStore) {
          switch (workUnitStore.type) {
            case "cache": {
              const error = Object.defineProperty(new Error(`Route ${workStore.route} used "headers" inside "use cache". Accessing Dynamic data sources inside a cache scope is not supported. If you need this data inside a cached function use "headers" outside of the cached function and pass the required dynamic data in as an argument. See more info here: https://nextjs.org/docs/messages/next-request-in-use-cache`), "__NEXT_ERROR_CODE", {
                value: "E304",
                enumerable: false,
                configurable: true
              });
              Error.captureStackTrace(error, headers);
              workStore.invalidDynamicUsageError ??= error;
              throw error;
            }
            case "private-cache": {
              const error = Object.defineProperty(new Error(`Route ${workStore.route} used "headers" inside "use cache: private". Accessing "headers" inside a private cache scope is not supported. If you need this data inside a cached function use "headers" outside of the cached function and pass the required dynamic data in as an argument. See more info here: https://nextjs.org/docs/messages/next-request-in-use-cache`), "__NEXT_ERROR_CODE", {
                value: "E742",
                enumerable: false,
                configurable: true
              });
              Error.captureStackTrace(error, headers);
              workStore.invalidDynamicUsageError ??= error;
              throw error;
            }
            case "unstable-cache":
              throw Object.defineProperty(new Error(`Route ${workStore.route} used "headers" inside a function cached with "unstable_cache(...)". Accessing Dynamic data sources inside a cache scope is not supported. If you need this data inside a cached function use "headers" outside of the cached function and pass the required dynamic data in as an argument. See more info here: https://nextjs.org/docs/app/api-reference/functions/unstable_cache`), "__NEXT_ERROR_CODE", {
                value: "E127",
                enumerable: false,
                configurable: true
              });
            case "prerender":
            case "prerender-client":
            case "prerender-runtime":
            case "prerender-ppr":
            case "prerender-legacy":
            case "request":
              break;
            default:
              workUnitStore;
          }
        }
        if (workStore.dynamicShouldError) {
          throw Object.defineProperty(new _staticgenerationbailout.StaticGenBailoutError(`Route ${workStore.route} with \`dynamic = "error"\` couldn't be rendered statically because it used \`headers\`. See more info here: https://nextjs.org/docs/app/building-your-application/rendering/static-and-dynamic#dynamic-rendering`), "__NEXT_ERROR_CODE", {
            value: "E525",
            enumerable: false,
            configurable: true
          });
        }
        if (workUnitStore) {
          switch (workUnitStore.type) {
            case "prerender":
            case "prerender-runtime":
              return makeHangingHeaders(workStore, workUnitStore);
            case "prerender-client":
              const exportName = "`headers`";
              throw Object.defineProperty(new _invarianterror.InvariantError(`${exportName} must not be used within a client component. Next.js should be preventing ${exportName} from being included in client components statically, but did not in this case.`), "__NEXT_ERROR_CODE", {
                value: "E693",
                enumerable: false,
                configurable: true
              });
            case "prerender-ppr":
              return (0, _dynamicrendering.postponeWithTracking)(workStore.route, callingExpression, workUnitStore.dynamicTracking);
            case "prerender-legacy":
              return (0, _dynamicrendering.throwToInterruptStaticGeneration)(callingExpression, workStore, workUnitStore);
            case "request":
              (0, _dynamicrendering.trackDynamicDataInDynamicRender)(workUnitStore);
              if (process.env.NODE_ENV === "development") {
                if (process.env.__NEXT_CACHE_COMPONENTS) {
                  return makeUntrackedHeadersWithDevWarnings(workUnitStore.headers, workStore == null ? void 0 : workStore.route);
                }
                return makeUntrackedExoticHeadersWithDevWarnings(workUnitStore.headers, workStore == null ? void 0 : workStore.route);
              } else {
                if (process.env.__NEXT_CACHE_COMPONENTS) {
                  return makeUntrackedHeaders(workUnitStore.headers);
                }
                return makeUntrackedExoticHeaders(workUnitStore.headers);
              }
              break;
            default:
              workUnitStore;
          }
        }
      }
      (0, _workunitasyncstorageexternal.throwForMissingRequestStore)(callingExpression);
    }
    var CachedHeaders = /* @__PURE__ */ new WeakMap();
    function makeHangingHeaders(workStore, prerenderStore) {
      const cachedHeaders = CachedHeaders.get(prerenderStore);
      if (cachedHeaders) {
        return cachedHeaders;
      }
      const promise = (0, _dynamicrenderingutils.makeHangingPromise)(prerenderStore.renderSignal, workStore.route, "`headers()`");
      CachedHeaders.set(prerenderStore, promise);
      return promise;
    }
    function makeUntrackedHeaders(underlyingHeaders) {
      const cachedHeaders = CachedHeaders.get(underlyingHeaders);
      if (cachedHeaders) {
        return cachedHeaders;
      }
      const promise = Promise.resolve(underlyingHeaders);
      CachedHeaders.set(underlyingHeaders, promise);
      return promise;
    }
    function makeUntrackedExoticHeaders(underlyingHeaders) {
      const cachedHeaders = CachedHeaders.get(underlyingHeaders);
      if (cachedHeaders) {
        return cachedHeaders;
      }
      const promise = Promise.resolve(underlyingHeaders);
      CachedHeaders.set(underlyingHeaders, promise);
      Object.defineProperties(promise, {
        append: {
          value: underlyingHeaders.append.bind(underlyingHeaders)
        },
        delete: {
          value: underlyingHeaders.delete.bind(underlyingHeaders)
        },
        get: {
          value: underlyingHeaders.get.bind(underlyingHeaders)
        },
        has: {
          value: underlyingHeaders.has.bind(underlyingHeaders)
        },
        set: {
          value: underlyingHeaders.set.bind(underlyingHeaders)
        },
        getSetCookie: {
          value: underlyingHeaders.getSetCookie.bind(underlyingHeaders)
        },
        forEach: {
          value: underlyingHeaders.forEach.bind(underlyingHeaders)
        },
        keys: {
          value: underlyingHeaders.keys.bind(underlyingHeaders)
        },
        values: {
          value: underlyingHeaders.values.bind(underlyingHeaders)
        },
        entries: {
          value: underlyingHeaders.entries.bind(underlyingHeaders)
        },
        [Symbol.iterator]: {
          value: underlyingHeaders[Symbol.iterator].bind(underlyingHeaders)
        }
      });
      return promise;
    }
    function makeUntrackedExoticHeadersWithDevWarnings(underlyingHeaders, route) {
      const cachedHeaders = CachedHeaders.get(underlyingHeaders);
      if (cachedHeaders) {
        return cachedHeaders;
      }
      const promise = (0, _dynamicrenderingutils.makeDevtoolsIOAwarePromise)(underlyingHeaders);
      CachedHeaders.set(underlyingHeaders, promise);
      Object.defineProperties(promise, {
        append: {
          value: function append() {
            const expression = `\`headers().append(${describeNameArg(arguments[0])}, ...)\``;
            syncIODev(route, expression);
            return underlyingHeaders.append.apply(underlyingHeaders, arguments);
          }
        },
        delete: {
          value: function _delete() {
            const expression = `\`headers().delete(${describeNameArg(arguments[0])})\``;
            syncIODev(route, expression);
            return underlyingHeaders.delete.apply(underlyingHeaders, arguments);
          }
        },
        get: {
          value: function get() {
            const expression = `\`headers().get(${describeNameArg(arguments[0])})\``;
            syncIODev(route, expression);
            return underlyingHeaders.get.apply(underlyingHeaders, arguments);
          }
        },
        has: {
          value: function has() {
            const expression = `\`headers().has(${describeNameArg(arguments[0])})\``;
            syncIODev(route, expression);
            return underlyingHeaders.has.apply(underlyingHeaders, arguments);
          }
        },
        set: {
          value: function set() {
            const expression = `\`headers().set(${describeNameArg(arguments[0])}, ...)\``;
            syncIODev(route, expression);
            return underlyingHeaders.set.apply(underlyingHeaders, arguments);
          }
        },
        getSetCookie: {
          value: function getSetCookie() {
            const expression = "`headers().getSetCookie()`";
            syncIODev(route, expression);
            return underlyingHeaders.getSetCookie.apply(underlyingHeaders, arguments);
          }
        },
        forEach: {
          value: function forEach() {
            const expression = "`headers().forEach(...)`";
            syncIODev(route, expression);
            return underlyingHeaders.forEach.apply(underlyingHeaders, arguments);
          }
        },
        keys: {
          value: function keys() {
            const expression = "`headers().keys()`";
            syncIODev(route, expression);
            return underlyingHeaders.keys.apply(underlyingHeaders, arguments);
          }
        },
        values: {
          value: function values() {
            const expression = "`headers().values()`";
            syncIODev(route, expression);
            return underlyingHeaders.values.apply(underlyingHeaders, arguments);
          }
        },
        entries: {
          value: function entries() {
            const expression = "`headers().entries()`";
            syncIODev(route, expression);
            return underlyingHeaders.entries.apply(underlyingHeaders, arguments);
          }
        },
        [Symbol.iterator]: {
          value: function() {
            const expression = "`...headers()` or similar iteration";
            syncIODev(route, expression);
            return underlyingHeaders[Symbol.iterator].apply(underlyingHeaders, arguments);
          }
        }
      });
      return promise;
    }
    function makeUntrackedHeadersWithDevWarnings(underlyingHeaders, route) {
      const cachedHeaders = CachedHeaders.get(underlyingHeaders);
      if (cachedHeaders) {
        return cachedHeaders;
      }
      const promise = (0, _dynamicrenderingutils.makeDevtoolsIOAwarePromise)(underlyingHeaders);
      const proxiedPromise = new Proxy(promise, {
        get(target, prop, receiver) {
          switch (prop) {
            case Symbol.iterator: {
              warnForSyncAccess(route, "`...headers()` or similar iteration");
              break;
            }
            case "append":
            case "delete":
            case "get":
            case "has":
            case "set":
            case "getSetCookie":
            case "forEach":
            case "keys":
            case "values":
            case "entries": {
              warnForSyncAccess(route, `\`headers().${prop}\``);
              break;
            }
            default: {
            }
          }
          return _reflect.ReflectAdapter.get(target, prop, receiver);
        }
      });
      CachedHeaders.set(underlyingHeaders, proxiedPromise);
      return proxiedPromise;
    }
    function describeNameArg(arg) {
      return typeof arg === "string" ? `'${arg}'` : "...";
    }
    function syncIODev(route, expression) {
      const workUnitStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      if (workUnitStore) {
        switch (workUnitStore.type) {
          case "request":
            if (workUnitStore.prerenderPhase === true) {
              (0, _dynamicrendering.trackSynchronousRequestDataAccessInDev)(workUnitStore);
            }
            break;
          case "prerender":
          case "prerender-client":
          case "prerender-runtime":
          case "prerender-ppr":
          case "prerender-legacy":
          case "cache":
          case "private-cache":
          case "unstable-cache":
            break;
          default:
            workUnitStore;
        }
      }
      warnForSyncAccess(route, expression);
    }
    var warnForSyncAccess = (0, _creatededupedbycallsiteservererrorlogger.createDedupedByCallsiteServerErrorLoggerDev)(createHeadersAccessError);
    function createHeadersAccessError(route, expression) {
      const prefix = route ? `Route "${route}" ` : "This route ";
      return Object.defineProperty(new Error(`${prefix}used ${expression}. \`headers()\` should be awaited before using its value. Learn more: https://nextjs.org/docs/messages/sync-dynamic-apis`), "__NEXT_ERROR_CODE", {
        value: "E277",
        enumerable: false,
        configurable: true
      });
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/request/draft-mode.js
var require_draft_mode = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/dist/server/request/draft-mode.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", {
      value: true
    });
    Object.defineProperty(exports2, "draftMode", {
      enumerable: true,
      get: function() {
        return draftMode;
      }
    });
    var _workunitasyncstorageexternal = require_work_unit_async_storage_external();
    var _workasyncstorageexternal = require_work_async_storage_external();
    var _dynamicrendering = require_dynamic_rendering();
    var _creatededupedbycallsiteservererrorlogger = require_create_deduped_by_callsite_server_error_logger();
    var _staticgenerationbailout = require_static_generation_bailout();
    var _hooksservercontext = require_hooks_server_context();
    var _invarianterror = require_invariant_error();
    var _reflect = require_reflect();
    function draftMode() {
      const callingExpression = "draftMode";
      const workStore = _workasyncstorageexternal.workAsyncStorage.getStore();
      const workUnitStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      if (!workStore || !workUnitStore) {
        (0, _workunitasyncstorageexternal.throwForMissingRequestStore)(callingExpression);
      }
      switch (workUnitStore.type) {
        case "prerender-runtime":
          return (0, _dynamicrendering.delayUntilRuntimeStage)(workUnitStore, createOrGetCachedDraftMode(workUnitStore.draftMode, workStore));
        case "request":
          return createOrGetCachedDraftMode(workUnitStore.draftMode, workStore);
        case "cache":
        case "private-cache":
        case "unstable-cache":
          const draftModeProvider = (0, _workunitasyncstorageexternal.getDraftModeProviderForCacheScope)(workStore, workUnitStore);
          if (draftModeProvider) {
            return createOrGetCachedDraftMode(draftModeProvider, workStore);
          }
        // Otherwise, we fall through to providing an empty draft mode.
        // eslint-disable-next-line no-fallthrough
        case "prerender":
        case "prerender-client":
        case "prerender-ppr":
        case "prerender-legacy":
          return createOrGetCachedDraftMode(null, workStore);
        default:
          return workUnitStore;
      }
    }
    function createOrGetCachedDraftMode(draftModeProvider, workStore) {
      const cacheKey = draftModeProvider ?? NullDraftMode;
      const cachedDraftMode = CachedDraftModes.get(cacheKey);
      if (cachedDraftMode) {
        return cachedDraftMode;
      }
      let promise;
      if (process.env.NODE_ENV === "development" && !(workStore == null ? void 0 : workStore.isPrefetchRequest)) {
        const route = workStore == null ? void 0 : workStore.route;
        if (process.env.__NEXT_CACHE_COMPONENTS) {
          return createDraftModeWithDevWarnings(draftModeProvider, route);
        }
        promise = createExoticDraftModeWithDevWarnings(draftModeProvider, route);
      } else {
        if (process.env.__NEXT_CACHE_COMPONENTS) {
          return Promise.resolve(new DraftMode(draftModeProvider));
        }
        promise = createExoticDraftMode(draftModeProvider);
      }
      CachedDraftModes.set(cacheKey, promise);
      return promise;
    }
    var NullDraftMode = {};
    var CachedDraftModes = /* @__PURE__ */ new WeakMap();
    function createExoticDraftMode(underlyingProvider) {
      const instance = new DraftMode(underlyingProvider);
      const promise = Promise.resolve(instance);
      Object.defineProperty(promise, "isEnabled", {
        get() {
          return instance.isEnabled;
        },
        enumerable: true,
        configurable: true
      });
      promise.enable = instance.enable.bind(instance);
      promise.disable = instance.disable.bind(instance);
      return promise;
    }
    function createExoticDraftModeWithDevWarnings(underlyingProvider, route) {
      const instance = new DraftMode(underlyingProvider);
      const promise = Promise.resolve(instance);
      Object.defineProperty(promise, "isEnabled", {
        get() {
          const expression = "`draftMode().isEnabled`";
          syncIODev(route, expression);
          return instance.isEnabled;
        },
        enumerable: true,
        configurable: true
      });
      Object.defineProperty(promise, "enable", {
        value: function get() {
          const expression = "`draftMode().enable()`";
          syncIODev(route, expression);
          return instance.enable.apply(instance, arguments);
        }
      });
      Object.defineProperty(promise, "disable", {
        value: function get() {
          const expression = "`draftMode().disable()`";
          syncIODev(route, expression);
          return instance.disable.apply(instance, arguments);
        }
      });
      return promise;
    }
    function createDraftModeWithDevWarnings(underlyingProvider, route) {
      const instance = new DraftMode(underlyingProvider);
      const promise = Promise.resolve(instance);
      const proxiedPromise = new Proxy(promise, {
        get(target, prop, receiver) {
          switch (prop) {
            case "isEnabled":
              warnForSyncAccess(route, `\`draftMode().${prop}\``);
              break;
            case "enable":
            case "disable": {
              warnForSyncAccess(route, `\`draftMode().${prop}()\``);
              break;
            }
            default: {
            }
          }
          return _reflect.ReflectAdapter.get(target, prop, receiver);
        }
      });
      return proxiedPromise;
    }
    var DraftMode = class {
      constructor(provider) {
        this._provider = provider;
      }
      get isEnabled() {
        if (this._provider !== null) {
          return this._provider.isEnabled;
        }
        return false;
      }
      enable() {
        trackDynamicDraftMode("draftMode().enable()", this.enable);
        if (this._provider !== null) {
          this._provider.enable();
        }
      }
      disable() {
        trackDynamicDraftMode("draftMode().disable()", this.disable);
        if (this._provider !== null) {
          this._provider.disable();
        }
      }
    };
    function syncIODev(route, expression) {
      const workUnitStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      if (workUnitStore) {
        switch (workUnitStore.type) {
          case "request":
            if (workUnitStore.prerenderPhase === true) {
              (0, _dynamicrendering.trackSynchronousRequestDataAccessInDev)(workUnitStore);
            }
            break;
          case "prerender":
          case "prerender-client":
          case "prerender-runtime":
          case "prerender-ppr":
          case "prerender-legacy":
          case "cache":
          case "private-cache":
          case "unstable-cache":
            break;
          default:
            workUnitStore;
        }
      }
      warnForSyncAccess(route, expression);
    }
    var warnForSyncAccess = (0, _creatededupedbycallsiteservererrorlogger.createDedupedByCallsiteServerErrorLoggerDev)(createDraftModeAccessError);
    function createDraftModeAccessError(route, expression) {
      const prefix = route ? `Route "${route}" ` : "This route ";
      return Object.defineProperty(new Error(`${prefix}used ${expression}. \`draftMode()\` should be awaited before using its value. Learn more: https://nextjs.org/docs/messages/sync-dynamic-apis`), "__NEXT_ERROR_CODE", {
        value: "E377",
        enumerable: false,
        configurable: true
      });
    }
    function trackDynamicDraftMode(expression, constructorOpt) {
      const workStore = _workasyncstorageexternal.workAsyncStorage.getStore();
      const workUnitStore = _workunitasyncstorageexternal.workUnitAsyncStorage.getStore();
      if (workStore) {
        if ((workUnitStore == null ? void 0 : workUnitStore.phase) === "after") {
          throw Object.defineProperty(new Error(`Route ${workStore.route} used "${expression}" inside \`after\`. The enabled status of draftMode can be read inside \`after\` but you cannot enable or disable draftMode. See more info here: https://nextjs.org/docs/app/api-reference/functions/after`), "__NEXT_ERROR_CODE", {
            value: "E348",
            enumerable: false,
            configurable: true
          });
        }
        if (workStore.dynamicShouldError) {
          throw Object.defineProperty(new _staticgenerationbailout.StaticGenBailoutError(`Route ${workStore.route} with \`dynamic = "error"\` couldn't be rendered statically because it used \`${expression}\`. See more info here: https://nextjs.org/docs/app/building-your-application/rendering/static-and-dynamic#dynamic-rendering`), "__NEXT_ERROR_CODE", {
            value: "E553",
            enumerable: false,
            configurable: true
          });
        }
        if (workUnitStore) {
          switch (workUnitStore.type) {
            case "cache":
            case "private-cache": {
              const error = Object.defineProperty(new Error(`Route ${workStore.route} used "${expression}" inside "use cache". The enabled status of draftMode can be read in caches but you must not enable or disable draftMode inside a cache. See more info here: https://nextjs.org/docs/messages/next-request-in-use-cache`), "__NEXT_ERROR_CODE", {
                value: "E246",
                enumerable: false,
                configurable: true
              });
              Error.captureStackTrace(error, constructorOpt);
              workStore.invalidDynamicUsageError ??= error;
              throw error;
            }
            case "unstable-cache":
              throw Object.defineProperty(new Error(`Route ${workStore.route} used "${expression}" inside a function cached with "unstable_cache(...)". The enabled status of draftMode can be read in caches but you must not enable or disable draftMode inside a cache. See more info here: https://nextjs.org/docs/app/api-reference/functions/unstable_cache`), "__NEXT_ERROR_CODE", {
                value: "E259",
                enumerable: false,
                configurable: true
              });
            case "prerender":
            case "prerender-runtime": {
              const error = Object.defineProperty(new Error(`Route ${workStore.route} used ${expression} without first calling \`await connection()\`. See more info here: https://nextjs.org/docs/messages/next-prerender-sync-headers`), "__NEXT_ERROR_CODE", {
                value: "E126",
                enumerable: false,
                configurable: true
              });
              return (0, _dynamicrendering.abortAndThrowOnSynchronousRequestDataAccess)(workStore.route, expression, error, workUnitStore);
            }
            case "prerender-client":
              const exportName = "`draftMode`";
              throw Object.defineProperty(new _invarianterror.InvariantError(`${exportName} must not be used within a client component. Next.js should be preventing ${exportName} from being included in client components statically, but did not in this case.`), "__NEXT_ERROR_CODE", {
                value: "E693",
                enumerable: false,
                configurable: true
              });
            case "prerender-ppr":
              return (0, _dynamicrendering.postponeWithTracking)(workStore.route, expression, workUnitStore.dynamicTracking);
            case "prerender-legacy":
              workUnitStore.revalidate = 0;
              const err = Object.defineProperty(new _hooksservercontext.DynamicServerError(`Route ${workStore.route} couldn't be rendered statically because it used \`${expression}\`. See more info here: https://nextjs.org/docs/messages/dynamic-server-error`), "__NEXT_ERROR_CODE", {
                value: "E558",
                enumerable: false,
                configurable: true
              });
              workStore.dynamicUsageDescription = expression;
              workStore.dynamicUsageStack = err.stack;
              throw err;
            case "request":
              (0, _dynamicrendering.trackDynamicDataInDynamicRender)(workUnitStore);
              break;
            default:
              workUnitStore;
          }
        }
      }
    }
  }
});

// node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/headers.js
var require_headers3 = __commonJS({
  "node_modules/.pnpm/next@15.5.28_@types+node@22_ba87e54e8a6b44683de4c0bf4800068b/node_modules/next/headers.js"(exports2, module2) {
    module2.exports.cookies = require_cookies3().cookies;
    module2.exports.headers = require_headers2().headers;
    module2.exports.draftMode = require_draft_mode().draftMode;
  }
});

// packages/contracts/dist/auth/index.js
var require_auth = __commonJS({
  "packages/contracts/dist/auth/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
  }
});

// packages/contracts/dist/rbac/index.js
var require_rbac = __commonJS({
  "packages/contracts/dist/rbac/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.STAFF_ROLE_SET = void 0;
    exports2.isPlatformStaffRole = isPlatformStaffRole2;
    exports2.isSuperAdmin = isSuperAdmin2;
    exports2.isStaffBearingAccount = isStaffBearingAccount2;
    exports2.STAFF_ROLE_SET = /* @__PURE__ */ new Set([
      "ADMIN",
      "SUPER_ADMIN",
      "PLATFORM_ADMIN",
      "BILLING_ADMIN",
      "SUPPORT_AGENT",
      "SUPPORT",
      "MODERATOR",
      "HEAD_MODERATOR",
      "ADMINISTRATOR",
      "HEAD_ADMINISTRATOR",
      "CO_FOUNDER",
      "FOUNDER"
    ]);
    function isPlatformStaffRole2(role) {
      if (!role)
        return false;
      return exports2.STAFF_ROLE_SET.has(role);
    }
    function isSuperAdmin2(role) {
      return role === "SUPER_ADMIN" || role === "FOUNDER";
    }
    function isStaffBearingAccount2(user) {
      if (!user)
        return false;
      if (user.superAdminClaimedAt != null)
        return true;
      if (user.role && user.role !== "STUDENT")
        return true;
      if (user.staffRoleId != null)
        return true;
      if (user.staffBranchId != null)
        return true;
      return false;
    }
  }
});

// packages/contracts/dist/audit/index.js
var require_audit = __commonJS({
  "packages/contracts/dist/audit/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.CANONICAL_AUDIT_CATEGORIES = void 0;
    exports2.CANONICAL_AUDIT_CATEGORIES = [
      { id: "ALL", label: "All Activity", description: "Complete authoritative administrative event stream" },
      { id: "SECURITY", label: "Security & Sessions", description: "Owner invariants, sessions, break-glass, MFA, and SSO" },
      { id: "STAFF", label: "Staff & RBAC", description: "Roles, promotions, overrides, and staff status" },
      { id: "USERS", label: "Users & Accounts", description: "Student verification, accounts, and regional settings" },
      { id: "BILLING", label: "Billing & Commerce", description: "Payments, wallet adjustments, orders, and settlements" },
      { id: "MEMBERSHIP", label: "Memberships", description: "Tier purchases, passes, allowances, and access matrix" },
      { id: "SUPPORT", label: "Support Desk", description: "Ticket assignments, escalations, and SLA policies" },
      { id: "COURSES", label: "Courses & Content", description: "Curricula, lectures, enrollments, and homepage updates" },
      { id: "SYSTEM", label: "System & Health", description: "Feature flags, remediation tasks, and global settings" }
    ];
  }
});

// packages/contracts/dist/curriculum/index.js
var require_curriculum = __commonJS({
  "packages/contracts/dist/curriculum/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
  }
});

// packages/contracts/dist/video/index.js
var require_video = __commonJS({
  "packages/contracts/dist/video/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
  }
});

// packages/contracts/dist/support/index.js
var require_support = __commonJS({
  "packages/contracts/dist/support/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
  }
});

// packages/contracts/dist/payments/reconciliation.js
var require_reconciliation = __commonJS({
  "packages/contracts/dist/payments/reconciliation.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.ALL_BANK_PRESET_KEYS = exports2.ALL_RECONCILIATION_LINE_STATUSES = exports2.ALL_FINGERPRINT_TYPES = exports2.ALL_RECONCILIATION_LINE_DIRECTIONS = exports2.ALL_RECONCILIATION_BATCH_STATUSES = exports2.ALL_STATEMENT_FORMATS = void 0;
    exports2.computeAuthoritativeTxidFingerprint = computeAuthoritativeTxidFingerprint;
    exports2.computeBalanceContinuityFingerprint = computeBalanceContinuityFingerprint;
    exports2.computeAmbiguousContentSignature = computeAmbiguousContentSignature;
    exports2.classifyFingerprintTier = classifyFingerprintTier;
    exports2.sanitizeFormulaInjection = sanitizeFormulaInjection;
    function sha256Hex(str) {
      try {
        if (typeof process !== "undefined" && process?.versions?.node && typeof require === "function") {
          const nodeCrypto = require("crypto");
          if (nodeCrypto && typeof nodeCrypto.createHash === "function") {
            return nodeCrypto.createHash("sha256").update(str, "utf8").digest("hex");
          }
        }
      } catch {
      }
      function rightRotate(value, amount) {
        return value >>> amount | value << 32 - amount;
      }
      const mathPow = Math.pow;
      const maxWord = mathPow(2, 32);
      const K = [];
      const H = [];
      let isPrime;
      let candidate = 2;
      let primeCounter = 0;
      while (primeCounter < 64) {
        isPrime = true;
        for (let factor = 2; factor * factor <= candidate; factor++) {
          if (candidate % factor === 0) {
            isPrime = false;
            break;
          }
        }
        if (isPrime) {
          if (primeCounter < 8)
            H[primeCounter] = mathPow(candidate, 0.5) * maxWord | 0;
          K[primeCounter] = mathPow(candidate, 1 / 3) * maxWord | 0;
          primeCounter++;
        }
        candidate++;
      }
      const utf8 = [];
      for (let i = 0; i < str.length; i++) {
        let charcode = str.charCodeAt(i);
        if (charcode < 128)
          utf8.push(charcode);
        else if (charcode < 2048)
          utf8.push(192 | charcode >> 6, 128 | charcode & 63);
        else if (charcode < 55296 || charcode >= 57344) {
          utf8.push(224 | charcode >> 12, 128 | charcode >> 6 & 63, 128 | charcode & 63);
        } else {
          i++;
          charcode = 65536 + ((charcode & 1023) << 10 | str.charCodeAt(i) & 1023);
          utf8.push(240 | charcode >> 18, 128 | charcode >> 12 & 63, 128 | charcode >> 6 & 63, 128 | charcode & 63);
        }
      }
      const length = utf8.length;
      utf8.push(128);
      while (utf8.length % 64 !== 56)
        utf8.push(0);
      const bitLength = length * 8;
      utf8.push(0, 0, 0, 0, bitLength >>> 24 & 255, bitLength >>> 16 & 255, bitLength >>> 8 & 255, bitLength & 255);
      const W = new Int32Array(64);
      for (let i = 0; i < utf8.length; i += 64) {
        for (let t = 0; t < 16; t++) {
          W[t] = utf8[i + t * 4] << 24 | utf8[i + t * 4 + 1] << 16 | utf8[i + t * 4 + 2] << 8 | utf8[i + t * 4 + 3];
        }
        for (let t = 16; t < 64; t++) {
          const s0 = rightRotate(W[t - 15], 7) ^ rightRotate(W[t - 15], 18) ^ W[t - 15] >>> 3;
          const s1 = rightRotate(W[t - 2], 17) ^ rightRotate(W[t - 2], 19) ^ W[t - 2] >>> 10;
          W[t] = W[t - 16] + s0 + W[t - 7] + s1 | 0;
        }
        let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
        for (let t = 0; t < 64; t++) {
          const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
          const ch = e & f ^ ~e & g;
          const temp1 = h + S1 + ch + K[t] + W[t] | 0;
          const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
          const maj = a & b ^ a & c ^ b & c;
          const temp2 = S0 + maj | 0;
          h = g;
          g = f;
          f = e;
          e = d + temp1 | 0;
          d = c;
          c = b;
          b = a;
          a = temp1 + temp2 | 0;
        }
        H[0] = H[0] + a | 0;
        H[1] = H[1] + b | 0;
        H[2] = H[2] + c | 0;
        H[3] = H[3] + d | 0;
        H[4] = H[4] + e | 0;
        H[5] = H[5] + f | 0;
        H[6] = H[6] + g | 0;
        H[7] = H[7] + h | 0;
      }
      let result = "";
      for (let i = 0; i < 8; i++) {
        result += (H[i] >>> 0).toString(16).padStart(8, "0");
      }
      return result;
    }
    exports2.ALL_STATEMENT_FORMATS = [
      "CSV",
      "MT940"
    ];
    exports2.ALL_RECONCILIATION_BATCH_STATUSES = [
      "UPLOADED",
      "PARSED",
      "PROCESSING",
      "COMPLETED",
      "FAILED"
    ];
    exports2.ALL_RECONCILIATION_LINE_DIRECTIONS = [
      "CREDIT",
      "DEBIT"
    ];
    exports2.ALL_FINGERPRINT_TYPES = [
      "AUTHORITATIVE_TXID",
      "BALANCE_CONTINUITY",
      "AMBIGUOUS"
    ];
    exports2.ALL_RECONCILIATION_LINE_STATUSES = [
      "UNMATCHED",
      "SUGGESTED",
      "MANUALLY_MATCHED",
      "SETTLED",
      "IGNORED",
      "DUPLICATE",
      "AMBIGUOUS_DUPLICATE"
    ];
    exports2.ALL_BANK_PRESET_KEYS = [
      "MEEZAN_BANK_PKR",
      "HBL_PKR",
      "BANK_ALFALAH_PKR",
      "STANDARD_CHARTERED_PKR",
      "WISE_MULTI_CURRENCY",
      "STANDARD_CHARTERED_GLOBAL_USD",
      "GENERIC_CSV"
    ];
    function computeAuthoritativeTxidFingerprint(params) {
      const normalizedTxid = params.bankTransactionId.trim().toUpperCase();
      const raw = [
        "TXID",
        params.bankAccountId.trim(),
        params.currency.trim().toUpperCase(),
        normalizedTxid
      ].join("|");
      return sha256Hex(raw);
    }
    function computeBalanceContinuityFingerprint(params) {
      const raw = [
        "BAL",
        params.bankAccountId.trim(),
        params.bookingDate.trim(),
        params.currency.trim().toUpperCase(),
        params.direction.trim().toUpperCase(),
        params.amountMinor.toString(),
        params.balanceAfterMinor.toString()
      ].join("|");
      return sha256Hex(raw);
    }
    function computeAmbiguousContentSignature(params) {
      const normalizedNarrative = params.rawNarrative.trim().toLowerCase().replace(/\s+/g, " ");
      const raw = [
        "AMBIGUOUS_CONTENT",
        params.bankAccountId.trim(),
        params.bookingDate.trim(),
        params.currency.trim().toUpperCase(),
        params.direction.trim().toUpperCase(),
        params.amountMinor.toString(),
        normalizedNarrative
      ].join("|");
      return sha256Hex(raw);
    }
    function classifyFingerprintTier(params) {
      if (params.bankTransactionId && params.bankTransactionId.trim().length > 0 && !params.hasConflictingTxidInStatement) {
        return "AUTHORITATIVE_TXID";
      }
      if (params.balanceAfterMinor !== void 0 && params.balanceAfterMinor !== null && !params.hasRepeatedBalanceOnSameDate) {
        return "BALANCE_CONTINUITY";
      }
      return "AMBIGUOUS";
    }
    function sanitizeFormulaInjection(value) {
      if (!value)
        return "";
      const trimmed = value.trim();
      const dangerousPrefixes = ["=", "+", "-", "@", "	", "\r"];
      if (dangerousPrefixes.some((prefix) => trimmed.startsWith(prefix))) {
        return `'${trimmed}`;
      }
      return trimmed;
    }
  }
});

// packages/contracts/dist/payments/dlq.js
var require_dlq = __commonJS({
  "packages/contracts/dist/payments/dlq.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.ALL_DEAD_LETTER_ERROR_CATEGORIES = exports2.ALL_DEAD_LETTER_JOB_STATES = exports2.ALL_DEAD_LETTER_JOB_TYPES = void 0;
    exports2.calculateDLQRetryDelaySeconds = calculateDLQRetryDelaySeconds2;
    exports2.validateAllowlistedDLQPayload = validateAllowlistedDLQPayload3;
    exports2.validateSanitizedDiagnosticMetadata = validateSanitizedDiagnosticMetadata;
    exports2.ALL_DEAD_LETTER_JOB_TYPES = [
      "WEBHOOK_FULFILLMENT",
      "ASYNC_PROVISIONING",
      "RECONCILIATION_SYNC"
    ];
    exports2.ALL_DEAD_LETTER_JOB_STATES = [
      "PENDING",
      "PROCESSING",
      "RETRYING",
      "EXHAUSTED_QUARANTINED",
      "RESOLVED",
      "DISCARDED"
    ];
    exports2.ALL_DEAD_LETTER_ERROR_CATEGORIES = [
      "TRANSIENT_INFRASTRUCTURE",
      "CONCURRENCY_CONFLICT",
      "BUSINESS_REJECTION",
      "UPSTREAM_PROVIDER"
    ];
    function calculateDLQRetryDelaySeconds2(attempt, baseDelaySec = 30, maxDelaySec = 7200) {
      if (attempt <= 0)
        return 0;
      const exponent = Math.pow(2, attempt - 1);
      const nominal = baseDelaySec * exponent;
      return Math.min(nominal, maxDelaySec);
    }
    var APPROVED_PAYLOAD_KEYS = /* @__PURE__ */ new Set([
      "orderId",
      "paymentAttemptId",
      "provider",
      "providerPaymentId",
      "eventType",
      "verifiedAt",
      "idempotencyKey",
      "amountMinor",
      "currency",
      "paymentProofHmac"
    ]);
    var APPROVED_PROVIDERS = /* @__PURE__ */ new Set([
      "SAFEPAY",
      "NOWPAYMENTS",
      "TELEGRAM",
      "EDCLIPSE_WALLET",
      "MANUAL_BANK_TRANSFER"
    ]);
    var APPROVED_CURRENCIES = /* @__PURE__ */ new Set(["USD", "PKR", "INR", "XTR"]);
    function validateAllowlistedDLQPayload3(payload) {
      const errors = [];
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return { valid: false, errors: ["Payload must be a non-null flat object"] };
      }
      const p = payload;
      const keys = Object.keys(p);
      for (const key of keys) {
        if (!APPROVED_PAYLOAD_KEYS.has(key)) {
          errors.push(`Disallowed unexpected key in DLQ payload: '${key}'`);
        }
      }
      const requiredKeys = [
        "orderId",
        "paymentAttemptId",
        "provider",
        "providerPaymentId",
        "eventType",
        "verifiedAt",
        "idempotencyKey",
        "amountMinor",
        "currency"
      ];
      for (const field of requiredKeys) {
        const val = p[field];
        if (val === void 0 || val === null) {
          errors.push(`Missing required field: '${field}'`);
          continue;
        }
        if (typeof val !== "string") {
          errors.push(`Field '${field}' must be a primitive string, got ${typeof val}`);
          continue;
        }
        if (val.trim().length === 0) {
          errors.push(`Field '${field}' must not be empty`);
        }
      }
      if (typeof p.orderId === "string" && p.orderId.length > 128) {
        errors.push("Field 'orderId' exceeds max length of 128 chars");
      }
      if (typeof p.paymentAttemptId === "string" && p.paymentAttemptId.length > 128) {
        errors.push("Field 'paymentAttemptId' exceeds max length of 128 chars");
      }
      if (typeof p.provider === "string" && !APPROVED_PROVIDERS.has(p.provider.toUpperCase())) {
        errors.push(`Invalid provider '${p.provider}'. Must be one of: ${Array.from(APPROVED_PROVIDERS).join(", ")}`);
      }
      if (typeof p.currency === "string" && !APPROVED_CURRENCIES.has(p.currency.toUpperCase())) {
        errors.push(`Invalid currency '${p.currency}'. Must be one of: ${Array.from(APPROVED_CURRENCIES).join(", ")}`);
      }
      if (typeof p.amountMinor === "string") {
        if (!/^\d+$/.test(p.amountMinor)) {
          errors.push("Field 'amountMinor' must be a numeric integer string");
        } else {
          const amountBig = BigInt(p.amountMinor);
          if (amountBig <= 0n) {
            errors.push("Field 'amountMinor' must be strictly positive (> 0)");
          }
        }
      }
      if (typeof p.verifiedAt === "string") {
        const timestamp = Date.parse(p.verifiedAt);
        if (isNaN(timestamp)) {
          errors.push("Field 'verifiedAt' must be a valid ISO 8601 timestamp string");
        }
      }
      if (p.paymentProofHmac !== void 0 && p.paymentProofHmac !== null) {
        if (typeof p.paymentProofHmac !== "string") {
          errors.push("Field 'paymentProofHmac' must be a string");
        } else if (p.paymentProofHmac.length > 255) {
          errors.push("Field 'paymentProofHmac' exceeds max length of 255 chars");
        }
      }
      const forbiddenPatterns = [
        "secret",
        "token",
        "key",
        "password",
        "authorization",
        "cookie",
        "card",
        "cvv",
        "pan",
        "ssn",
        "stack",
        "trace",
        "__proto__",
        "constructor"
      ];
      for (const key of keys) {
        const lowerKey = key.toLowerCase();
        if (lowerKey === "paymentproofhmac" || lowerKey === "idempotencykey") {
          continue;
        }
        for (const pattern of forbiddenPatterns) {
          if (lowerKey.includes(pattern)) {
            errors.push(`Payload contains forbidden security key: '${key}'`);
          }
        }
      }
      return { valid: errors.length === 0, errors };
    }
    function validateSanitizedDiagnosticMetadata(metadata) {
      const errors = [];
      if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
        return { valid: false, errors: ["Diagnostic metadata must be a non-null flat object"] };
      }
      const m = metadata;
      const allowedMetaKeys = /* @__PURE__ */ new Set([
        "workerId",
        "durationMs",
        "retryCount",
        "httpStatus",
        "sanitizedDetails",
        "timestamp"
      ]);
      for (const key of Object.keys(m)) {
        if (!allowedMetaKeys.has(key)) {
          errors.push(`Disallowed diagnostic metadata key: '${key}'`);
        }
      }
      if (m.workerId !== void 0 && typeof m.workerId !== "string") {
        errors.push("Metadata 'workerId' must be a string");
      }
      if (m.durationMs !== void 0 && (typeof m.durationMs !== "number" || m.durationMs < 0)) {
        errors.push("Metadata 'durationMs' must be a non-negative number");
      }
      if (m.retryCount !== void 0 && (typeof m.retryCount !== "number" || m.retryCount < 0)) {
        errors.push("Metadata 'retryCount' must be a non-negative number");
      }
      if (m.httpStatus !== void 0 && (typeof m.httpStatus !== "number" || m.httpStatus < 100 || m.httpStatus > 599)) {
        errors.push("Metadata 'httpStatus' must be a valid HTTP status code (100-599)");
      }
      if (m.sanitizedDetails !== void 0) {
        if (typeof m.sanitizedDetails !== "string") {
          errors.push("Metadata 'sanitizedDetails' must be a string");
        } else if (m.sanitizedDetails.length > 500) {
          errors.push("Metadata 'sanitizedDetails' exceeds max length of 500 chars");
        }
      }
      return { valid: errors.length === 0, errors };
    }
  }
});

// packages/contracts/dist/payments/index.js
var require_payments = __commonJS({
  "packages/contracts/dist/payments/index.js"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __exportStar = exports2 && exports2.__exportStar || function(m, exports3) {
      for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports3, p)) __createBinding(exports3, m, p);
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.SUPPORTED_BANK_CURRENCIES = exports2.ALL_PAYMENT_METHODS = void 0;
    exports2.ALL_PAYMENT_METHODS = [
      "WALLET",
      "CARD",
      "TELEGRAM_STARS",
      "CRYPTO",
      "BANK_TRANSFER"
    ];
    exports2.SUPPORTED_BANK_CURRENCIES = [
      "PKR",
      "USD",
      "INR"
    ];
    __exportStar(require_reconciliation(), exports2);
    __exportStar(require_dlq(), exports2);
  }
});

// packages/contracts/dist/common/index.js
var require_common = __commonJS({
  "packages/contracts/dist/common/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
  }
});

// packages/contracts/dist/index.js
var require_dist = __commonJS({
  "packages/contracts/dist/index.js"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __exportStar = exports2 && exports2.__exportStar || function(m, exports3) {
      for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports3, p)) __createBinding(exports3, m, p);
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    __exportStar(require_auth(), exports2);
    __exportStar(require_rbac(), exports2);
    __exportStar(require_audit(), exports2);
    __exportStar(require_curriculum(), exports2);
    __exportStar(require_video(), exports2);
    __exportStar(require_support(), exports2);
    __exportStar(require_payments(), exports2);
    __exportStar(require_common(), exports2);
  }
});

// src/lib/types.ts
var import_contracts;
var init_types = __esm({
  "src/lib/types.ts"() {
    "use strict";
    import_contracts = __toESM(require_dist());
  }
});

// scripts/run_dlq_worker.ts
var run_dlq_worker_exports = {};
__export(run_dlq_worker_exports, {
  resolveBatchSize: () => resolveBatchSize
});
module.exports = __toCommonJS(run_dlq_worker_exports);

// src/lib/payments/dlq-worker.ts
init_db();

// src/lib/payments/fulfillment-service-5-0.ts
init_db();

// src/lib/membership-allowances.ts
var BASELINE_TIER_ALLOWANCES = {
  starter: { initial: 1, renewal: 1 },
  core: { initial: 2, renewal: 1 },
  plus: { initial: 5, renewal: 3 },
  elite: { initial: 8, renewal: 5 },
  standard: { initial: 3, renewal: 2 },
  pro: { initial: 5, renewal: 3 },
  unlimited: { initial: 999, renewal: 999 }
};
function getTierAllowanceConfig(tier) {
  if (tier.isUnlimited) {
    return { initialAllowance: 999, renewalAllowance: 999, isUnlimited: true };
  }
  const slug = (tier.slug || "").toLowerCase().trim();
  const baseline = BASELINE_TIER_ALLOWANCES[slug];
  const initialAllowance = typeof tier.courseAllowance === "number" && tier.courseAllowance > 0 ? tier.courseAllowance : baseline?.initial ?? 3;
  const renewalAllowance = typeof tier.renewalAllowance === "number" && tier.renewalAllowance > 0 ? tier.renewalAllowance : baseline?.renewal ?? Math.min(initialAllowance, 1);
  return {
    initialAllowance,
    renewalAllowance,
    isUnlimited: false
  };
}
function resolvePurchaseAllowance(tier, isRenewal) {
  const config = getTierAllowanceConfig(tier);
  if (config.isUnlimited) {
    return {
      allowance: 999,
      isRenewal,
      allowanceType: "UNLIMITED",
      explanation: "Unlimited courses included with membership."
    };
  }
  if (isRenewal) {
    return {
      allowance: config.renewalAllowance,
      isRenewal: true,
      allowanceType: "RENEWAL",
      explanation: `Granted 30-day renewal allowance of ${config.renewalAllowance} course credit${config.renewalAllowance > 1 ? "s" : ""} (DEC-030).`
    };
  }
  return {
    allowance: config.initialAllowance,
    isRenewal: false,
    allowanceType: "INITIAL",
    explanation: `Granted initial first-purchase allowance of ${config.initialAllowance} course credits (DEC-030).`
  };
}

// src/lib/auth-server.ts
var import_headers = __toESM(require_headers3());

// node_modules/.pnpm/bcryptjs@3.0.3/node_modules/bcryptjs/index.js
var nextTick = typeof setImmediate === "function" ? setImmediate : typeof scheduler === "object" && typeof scheduler.postTask === "function" ? scheduler.postTask.bind(scheduler) : setTimeout;
var BASE64_CODE = "./ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".split("");

// src/lib/auth-server.ts
init_db();
init_types();

// src/lib/payments/regional.ts
init_db();

// src/lib/course-access-resolver.ts
init_db();

// src/lib/subscription-resolver.ts
init_db();

// src/lib/starter-tier.ts
function isStarterCreditPaused(activeSubscription, now = /* @__PURE__ */ new Date()) {
  if (!activeSubscription) return false;
  if (activeSubscription.status !== "ACTIVE") return false;
  if (activeSubscription.expiresAt && new Date(activeSubscription.expiresAt) <= now) return false;
  const slug = activeSubscription.tier?.slug || activeSubscription.tierSlug;
  return Boolean(slug && slug.toLowerCase() !== "starter");
}
function evaluateStarterCreditIssuance(params) {
  const now = params.now || /* @__PURE__ */ new Date();
  const activeSub = params.activeSubscription || null;
  const isPaused = isStarterCreditPaused(activeSub, now);
  const CYCLE_DURATION_MS = 30 * 24 * 60 * 60 * 1e3;
  if (isPaused && activeSub) {
    const expiresAt = activeSub.expiresAt ? new Date(activeSub.expiresAt) : now;
    const tierSlug = activeSub.tier?.slug || activeSub.tierSlug || "paid";
    return {
      isEligible: false,
      isPaused: true,
      pauseReason: "ACTIVE_PAID_MEMBERSHIP",
      activePaidTierSlug: tierSlug,
      activePaidExpiresAt: expiresAt,
      resumeDate: expiresAt,
      accumulatedDeferredCredits: 0,
      currentCycleStart: now,
      nextCycleDate: expiresAt,
      explanation: `Starter credit issuance is paused while your active ${tierSlug.toUpperCase()} membership is active. Issuance will resume on ${expiresAt.toISOString().split("T")[0]} without deferred credit backlog.`
    };
  }
  let cycleAnchor = params.userCreatedAt ? new Date(params.userCreatedAt) : now;
  if (params.lastExpiredSubscription?.expiresAt && new Date(params.lastExpiredSubscription.expiresAt) <= now) {
    cycleAnchor = new Date(params.lastExpiredSubscription.expiresAt);
  }
  const elapsedMs = Math.max(0, now.getTime() - cycleAnchor.getTime());
  const cyclesCompleted = Math.floor(elapsedMs / CYCLE_DURATION_MS);
  const currentCycleStart = new Date(cycleAnchor.getTime() + cyclesCompleted * CYCLE_DURATION_MS);
  const nextCycleDate = new Date(currentCycleStart.getTime() + CYCLE_DURATION_MS);
  return {
    isEligible: true,
    isPaused: false,
    pauseReason: null,
    activePaidTierSlug: null,
    activePaidExpiresAt: null,
    resumeDate: null,
    accumulatedDeferredCredits: 0,
    // Invariant: No backlog stacking
    currentCycleStart,
    nextCycleDate,
    explanation: `Active Starter tier. Next rolling credit issuance cycle on ${nextCycleDate.toISOString().split("T")[0]}.`
  };
}

// src/lib/starter-lifecycle.ts
init_db();
var STARTER_CYCLE_DAYS = 30;
var STARTER_CYCLE_MS = STARTER_CYCLE_DAYS * 24 * 60 * 60 * 1e3;
var STARTER_COURSE_ACCESS_DAYS = 30;
var STARTER_COURSE_ACCESS_MS = STARTER_COURSE_ACCESS_DAYS * 24 * 60 * 60 * 1e3;
var STARTER_MAX_CREDIT_BALANCE = 1;
async function getStarterCycleState(userId, options) {
  const now = options?.now || /* @__PURE__ */ new Date();
  const db = options?.tx || prisma;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      emailVerifiedAt: true,
      status: true,
      createdAt: true,
      freeCourseAllowance: true
    }
  });
  if (!user) {
    return {
      isVerified: false,
      isEligible: false,
      isPaused: false,
      pauseReason: "UNVERIFIED_EMAIL",
      activePaidTierSlug: null,
      activePaidExpiresAt: null,
      resumeDate: null,
      availableCredits: 0,
      currentCycleStart: now,
      nextCycleDate: new Date(now.getTime() + STARTER_CYCLE_MS),
      cycleRedeemed: false,
      lastRedemptionAt: null,
      explanation: "User account not found."
    };
  }
  if (!user.emailVerifiedAt) {
    return {
      isVerified: false,
      isEligible: false,
      isPaused: false,
      pauseReason: "UNVERIFIED_EMAIL",
      activePaidTierSlug: null,
      activePaidExpiresAt: null,
      resumeDate: null,
      availableCredits: 0,
      currentCycleStart: user.createdAt,
      nextCycleDate: new Date(user.createdAt.getTime() + STARTER_CYCLE_MS),
      cycleRedeemed: false,
      lastRedemptionAt: null,
      explanation: "Email verification required to activate Starter tier credits (DEC-004)."
    };
  }
  if (user.status !== "ACTIVE") {
    return {
      isVerified: true,
      isEligible: false,
      isPaused: false,
      pauseReason: "ACCOUNT_NOT_ACTIVE",
      activePaidTierSlug: null,
      activePaidExpiresAt: null,
      resumeDate: null,
      availableCredits: 0,
      currentCycleStart: user.emailVerifiedAt,
      nextCycleDate: new Date(user.emailVerifiedAt.getTime() + STARTER_CYCLE_MS),
      cycleRedeemed: false,
      lastRedemptionAt: null,
      explanation: `Account status is ${user.status}. Active account required.`
    };
  }
  const activeSub = await db.subscriptionPeriod.findFirst({
    where: {
      userId,
      status: "ACTIVE",
      expiresAt: { gt: now }
    },
    orderBy: { expiresAt: "desc" },
    include: { tier: true }
  });
  const isPaused = isStarterCreditPaused(activeSub, now);
  if (isPaused && activeSub) {
    const tierSlug = activeSub.tier?.slug || "paid";
    const expiresAt = activeSub.expiresAt;
    return {
      isVerified: true,
      isEligible: false,
      isPaused: true,
      pauseReason: "ACTIVE_PAID_MEMBERSHIP",
      activePaidTierSlug: tierSlug,
      activePaidExpiresAt: expiresAt,
      resumeDate: expiresAt,
      availableCredits: 0,
      // Invariant: Starter credits paused during paid membership
      currentCycleStart: now,
      nextCycleDate: expiresAt,
      cycleRedeemed: false,
      lastRedemptionAt: null,
      explanation: `Starter credit issuance is paused while active ${tierSlug.toUpperCase()} membership is active (DEC-027). Resumes on ${expiresAt.toISOString().split("T")[0]} with zero backlog accumulation.`
    };
  }
  let cycleAnchor = user.emailVerifiedAt;
  const latestExpiredSub = await db.subscriptionPeriod.findFirst({
    where: {
      userId,
      status: { in: ["EXPIRED", "ACTIVE"] },
      expiresAt: { lte: now }
    },
    orderBy: { expiresAt: "desc" }
  });
  if (latestExpiredSub?.expiresAt && latestExpiredSub.expiresAt <= now) {
    cycleAnchor = latestExpiredSub.expiresAt;
  }
  const elapsedMs = Math.max(0, now.getTime() - cycleAnchor.getTime());
  const cyclesCompleted = Math.floor(elapsedMs / STARTER_CYCLE_MS);
  const currentCycleStart = new Date(cycleAnchor.getTime() + cyclesCompleted * STARTER_CYCLE_MS);
  const nextCycleDate = new Date(currentCycleStart.getTime() + STARTER_CYCLE_MS);
  const currentCycleRedemption = await db.enrollment.findFirst({
    where: {
      userId,
      consumesFreeSlot: true,
      subscriptionPeriodId: null,
      // Starter tier redemptions have no subscriptionPeriodId
      grantedAt: {
        gte: currentCycleStart,
        lt: nextCycleDate
      }
    },
    orderBy: { grantedAt: "desc" }
  });
  const cycleRedeemed = Boolean(currentCycleRedemption);
  const availableCredits = cycleRedeemed ? 0 : STARTER_MAX_CREDIT_BALANCE;
  return {
    isVerified: true,
    isEligible: true,
    isPaused: false,
    pauseReason: null,
    activePaidTierSlug: null,
    activePaidExpiresAt: null,
    resumeDate: null,
    availableCredits,
    currentCycleStart,
    nextCycleDate,
    cycleRedeemed,
    lastRedemptionAt: currentCycleRedemption?.grantedAt || null,
    explanation: cycleRedeemed ? `Starter credit already used for current 30-day cycle. Next credit available on ${nextCycleDate.toISOString().split("T")[0]}.` : `1 Starter credit available for current 30-day cycle (renews on ${nextCycleDate.toISOString().split("T")[0]}).`
  };
}

// src/lib/subscription-resolver.ts
async function resolveUserSubscription(userId) {
  const now = /* @__PURE__ */ new Date();
  const activeSubs = await prisma.subscriptionPeriod.findMany({
    where: {
      userId,
      status: "ACTIVE",
      expiresAt: { gt: now }
    },
    orderBy: { startedAt: "desc" },
    include: {
      tier: true,
      offer: true
    }
  });
  const activeSub = activeSubs.find((s) => s.startedAt && s.startedAt <= now) || null;
  if (activeSub) {
    const overallExpiresAt = activeSubs.reduce(
      (max, s) => s.expiresAt > max ? s.expiresAt : max,
      activeSub.expiresAt
    );
    const isUnlimited = Boolean(activeSub.tier?.isUnlimited) || activeSub.baseAllowanceSnapshot >= 999 || activeSub.totalAllowanceSnapshot >= 999;
    const activeEnrollments = await prisma.enrollment.findMany({
      where: {
        userId,
        status: { in: ["ACTIVE", "REVOKED"] },
        consumesFreeSlot: true,
        OR: [
          { subscriptionPeriodId: activeSub.id },
          { grantedAt: { gte: activeSub.startedAt, lte: activeSub.expiresAt } }
        ]
      },
      select: { allowanceCost: true }
    });
    const usedCount = activeEnrollments.reduce((sum, enr) => sum + (enr.allowanceCost || 1), 0);
    const totalAllowance = isUnlimited ? 999 : activeSub.totalAllowanceSnapshot || activeSub.tier?.courseAllowance || 3;
    const remaining = isUnlimited ? 999 : Math.max(0, totalAllowance - usedCount);
    const displayName = activeSub.tierNameSnapshot || activeSub.tier?.name || activeSub.offerNameSnapshot || activeSub.offer?.name || "Membership";
    return {
      hasActiveMembership: true,
      membershipType: isUnlimited ? "UNLIMITED" : "NORMAL",
      expiresAt: overallExpiresAt,
      startedAt: activeSub.startedAt,
      subscriptionId: activeSub.id,
      tierId: activeSub.tierId,
      tierName: activeSub.tier?.name || activeSub.tierNameSnapshot || null,
      tierSlug: activeSub.tier?.slug || null,
      accessMode: activeSub.tier?.accessMode || "SELECTED_COURSE_RULES",
      offerName: activeSub.offer?.name || activeSub.offerNameSnapshot || null,
      allowance: {
        total: isUnlimited ? 0 : totalAllowance,
        used: usedCount,
        remaining,
        isUnlimited,
        tierName: displayName,
        offerName: displayName
      },
      isExpired: false,
      isCancelled: false,
      lastSubscriptionStatus: "ACTIVE",
      starterIssuance: evaluateStarterCreditIssuance({
        userId,
        activeSubscription: activeSub,
        now
      })
    };
  }
  const latestHistoricalSub = await prisma.subscriptionPeriod.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { tier: true, offer: true }
  });
  const isExpired = Boolean(
    latestHistoricalSub && (latestHistoricalSub.status === "EXPIRED" || latestHistoricalSub.status === "ACTIVE" && latestHistoricalSub.expiresAt <= now)
  );
  const isCancelled = Boolean(
    latestHistoricalSub && (latestHistoricalSub.status === "CANCELLED" || latestHistoricalSub.status === "REVOKED" || latestHistoricalSub.status === "REFUNDED")
  );
  const starterState = await getStarterCycleState(userId, { now });
  return {
    hasActiveMembership: false,
    membershipType: "NONE",
    expiresAt: latestHistoricalSub?.expiresAt || null,
    startedAt: latestHistoricalSub?.startedAt || null,
    subscriptionId: null,
    tierId: null,
    tierName: starterState.isEligible ? "Starter (Free)" : null,
    tierSlug: starterState.isEligible ? "starter" : null,
    accessMode: null,
    offerName: null,
    allowance: {
      total: starterState.isEligible ? 1 : 0,
      used: starterState.cycleRedeemed ? 1 : 0,
      remaining: starterState.availableCredits,
      isUnlimited: false,
      offerName: latestHistoricalSub?.offerNameSnapshot || void 0,
      tierName: starterState.isEligible ? "Starter (Free)" : latestHistoricalSub?.tierNameSnapshot || void 0
    },
    isExpired,
    isCancelled,
    lastSubscriptionStatus: latestHistoricalSub?.status || null,
    starterIssuance: evaluateStarterCreditIssuance({
      userId,
      activeSubscription: null,
      lastExpiredSubscription: latestHistoricalSub,
      now
    })
  };
}
async function syncUserMembership(userId) {
  const resolved = await resolveUserSubscription(userId);
  await prisma.user.update({
    where: { id: userId },
    data: {
      membershipType: resolved.membershipType,
      freeCourseAllowance: resolved.allowance.remaining,
      isUnlimitedFreeCourses: resolved.allowance.isUnlimited,
      membershipExpiresAt: resolved.expiresAt
    }
  });
  return resolved;
}

// src/lib/course-access-resolver.ts
init_types();

// src/lib/auth-server.ts
async function createAuditLog(params) {
  const db = params.client || prisma;
  try {
    if (db?.auditLog?.create) {
      await db.auditLog.create({
        data: {
          action: params.action,
          userId: params.userId || null,
          adminId: params.adminId || null,
          courseId: params.courseId || null,
          metadata: params.metadata ? JSON.stringify(params.metadata) : null
        }
      });
    }
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}

// src/lib/wallet.ts
init_db();
async function getOrCreateActiveWalletEra(userId, client = prisma) {
  let activeEra = await client.walletEra.findFirst({
    where: { userId, closedAt: null },
    orderBy: { eraNumber: "desc" }
  });
  if (!activeEra) {
    const user = await client.user.findUnique({
      where: { id: userId },
      select: { pricingRegion: true, walletCurrency: true, createdAt: true }
    });
    if (user) {
      const region = user.pricingRegion || "GLOBAL";
      const currency = user.walletCurrency || (region === "PK" ? "PKR" : region === "IN" ? "INR" : "USD");
      try {
        activeEra = await client.walletEra.create({
          data: {
            userId,
            eraNumber: 1,
            region,
            currency,
            openedAt: user.createdAt,
            closedAt: null,
            closingBalanceMinor: 0,
            reason: "Initial active regional wallet era"
          }
        });
        await client.walletTransaction.updateMany({
          where: { userId, walletEraId: null },
          data: { walletEraId: activeEra.id }
        });
        await client.payment.updateMany({
          where: { userId, walletEraId: null },
          data: { walletEraId: activeEra.id }
        });
      } catch (err) {
        if (err?.code === "P2002" || err?.message?.includes("Unique constraint") || err?.message?.includes("unique")) {
          activeEra = await client.walletEra.findFirst({
            where: { userId, closedAt: null },
            orderBy: { eraNumber: "desc" }
          });
        } else {
          throw err;
        }
      }
    }
  }
  return activeEra;
}
async function creditUserWallet(params) {
  const {
    userId,
    amountMinor,
    type = "PAYMENT_CREDIT",
    source = "MANUAL_PAYMENT",
    description,
    paymentId,
    referenceId,
    adminId,
    createdByAdminId,
    tx
  } = params;
  if (amountMinor <= 0) {
    throw new Error("Credit amount must be greater than zero.");
  }
  const effectiveAdminId = adminId || createdByAdminId || null;
  const execute = async (client) => {
    const userRows = await client.$queryRaw`
      SELECT id, "walletBalanceMinor", "walletCurrency", "pricingRegion"
      FROM "User"
      WHERE id = ${userId}
      FOR UPDATE
    `;
    const u = userRows && userRows.length > 0 ? userRows[0] : null;
    let effectiveCurrency = params.currency;
    if (!effectiveCurrency) {
      effectiveCurrency = u?.walletCurrency || (u?.pricingRegion === "PK" ? "PKR" : u?.pricingRegion === "IN" ? "INR" : "USD");
    }
    const activeEra = await getOrCreateActiveWalletEra(userId, client);
    const transaction = await client.walletTransaction.create({
      data: {
        userId,
        amountMinor: Math.floor(amountMinor),
        currency: (effectiveCurrency || "USD").toUpperCase(),
        type,
        status: "COMPLETED",
        source,
        description,
        paymentId: paymentId || null,
        referenceId: referenceId || null,
        createdByAdminId: effectiveAdminId,
        walletEraId: activeEra?.id || null
      }
    });
    const updatedUser = await client.user.update({
      where: { id: userId },
      data: {
        walletBalanceMinor: { increment: Math.floor(amountMinor) }
      },
      select: { walletBalanceMinor: true }
    });
    await createAuditLog({
      action: "WALLET_CREDITED",
      userId,
      adminId: effectiveAdminId,
      metadata: {
        amountMinor: Math.floor(amountMinor),
        type,
        paymentId,
        newBalanceMinor: updatedUser.walletBalanceMinor,
        description
      },
      client
    });
    return {
      id: transaction.id,
      transaction,
      newBalanceMinor: updatedUser.walletBalanceMinor
    };
  };
  if (tx) {
    return await execute(tx);
  } else {
    return await prisma.$transaction(execute);
  }
}

// src/lib/referral-service.ts
async function qualifyReferralForSubscriptionPurchase(tx, params) {
  const { referredUserId, paymentId, subscriptionPeriodId } = params;
  const now = /* @__PURE__ */ new Date();
  const referral = await tx.referral.findFirst({
    where: {
      referredUserId,
      status: "PENDING"
    },
    include: {
      referrer: {
        select: { id: true, email: true, status: true, loyaltyPoints: true }
      },
      referredUser: {
        select: { id: true, email: true, status: true }
      }
    }
  });
  if (!referral) {
    return { qualified: false, reason: "NO_PENDING_REFERRAL" };
  }
  if (referral.referrerId === referredUserId) {
    return { qualified: false, reason: "SELF_REFERRAL_DISQUALIFIED" };
  }
  if (!referral.referrer || referral.referrer.status !== "ACTIVE") {
    return { qualified: false, reason: "REFERRER_INACTIVE" };
  }
  if (paymentId) {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, status: true, purpose: true, userId: true, tierId: true, offerId: true }
    });
    if (!payment) {
      return { qualified: false, reason: "PAYMENT_NOT_FOUND" };
    }
    const settledStatuses = ["PAID", "VERIFIED", "MANUALLY_VERIFIED"];
    if (!settledStatuses.includes(payment.status)) {
      return { qualified: false, reason: "PAYMENT_NOT_SETTLED" };
    }
    const isSubscriptionPurpose = payment.purpose === "SUBSCRIPTION_PURCHASE" || Boolean(payment.tierId) || Boolean(payment.offerId);
    if (!isSubscriptionPurpose) {
      return { qualified: false, reason: "NON_SUBSCRIPTION_PURCHASE" };
    }
    if (payment.userId && payment.userId !== referredUserId) {
      return { qualified: false, reason: "PAYMENT_USER_MISMATCH" };
    }
  }
  const priorPaidSubscriptionsCount = await tx.subscriptionPeriod.count({
    where: {
      userId: referredUserId,
      source: "PURCHASE",
      ...subscriptionPeriodId ? { id: { not: subscriptionPeriodId } } : {}
    }
  });
  if (priorPaidSubscriptionsCount > 0) {
    return {
      qualified: false,
      reason: "NOT_FIRST_PURCHASE: Ordinary subscription renewals do not award referral points"
    };
  }
  let loyaltySetting = await tx.loyaltySetting.findUnique({
    where: { id: "default" }
  });
  if (!loyaltySetting) {
    loyaltySetting = await tx.loyaltySetting.create({
      data: {
        id: "default",
        referralProgramEnabled: true,
        referralQualificationRule: "SUBSCRIPTION_PURCHASE",
        pointsPerQualifiedReferral: 50
      }
    });
  }
  if (!loyaltySetting.referralProgramEnabled) {
    return { qualified: false, reason: "REFERRAL_PROGRAM_DISABLED" };
  }
  if (loyaltySetting.referralQualificationRule !== "SUBSCRIPTION_PURCHASE") {
    return {
      qualified: false,
      reason: `RULE_MISMATCH: Current rule is ${loyaltySetting.referralQualificationRule}`
    };
  }
  const pointsToAward = loyaltySetting.pointsPerQualifiedReferral || 50;
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${referral.referrerId} FOR UPDATE`;
  const claim = await tx.referral.updateMany({
    where: { id: referral.id, status: "PENDING" },
    data: {
      status: "QUALIFIED",
      rewardIssuedAt: now,
      paymentId
    }
  });
  if (claim.count === 0) {
    return { qualified: false, reason: "ALREADY_QUALIFIED_CONCURRENTLY" };
  }
  await tx.user.update({
    where: { id: referral.referrerId },
    data: {
      loyaltyPoints: { increment: pointsToAward }
    }
  });
  const studentIdentifier = referral.referredUser?.email || referredUserId;
  await tx.loyaltyTransaction.create({
    data: {
      userId: referral.referrerId,
      pointsDelta: pointsToAward,
      type: "REFERRAL_REWARD",
      source: "REFERRAL_QUALIFIED",
      reference: referral.id,
      description: `Referral reward (+${pointsToAward} pts) for qualified subscription purchase by student ${studentIdentifier}`
    }
  });
  await tx.notification.create({
    data: {
      userId: referral.referrerId,
      title: "Referral Reward Earned",
      message: `You earned +${pointsToAward} loyalty points because your referred learner activated their first paid membership!`,
      type: "ACCOUNT",
      link: "/rewards",
      isPopup: false
    }
  });
  return {
    qualified: true,
    pointsAwarded: pointsToAward,
    referrerId: referral.referrerId,
    referralId: referral.id
  };
}

// src/lib/payments/state-machine-5-0.ts
var InvalidOrderTransitionError = class extends Error {
  constructor(from, to) {
    super(`INVALID_ORDER_TRANSITION: Cannot transition Order from "${from}" to "${to}".`);
    this.from = from;
    this.to = to;
    this.name = "InvalidOrderTransitionError";
  }
  from;
  to;
};
var InvalidAttemptTransitionError = class extends Error {
  constructor(from, to) {
    super(`INVALID_ATTEMPT_TRANSITION: Cannot transition PaymentAttempt from "${from}" to "${to}".`);
    this.from = from;
    this.to = to;
    this.name = "InvalidAttemptTransitionError";
  }
  from;
  to;
};
var LEGAL_ORDER_TRANSITIONS = {
  PENDING: ["PROCESSING", "PAID", "FULFILLED", "CANCELLED", "EXPIRED", "FAILED"],
  PROCESSING: ["PAID", "FULFILLED", "CANCELLED", "EXPIRED", "FAILED"],
  PAID: ["FULFILLED", "REFUNDED"],
  FULFILLED: ["REFUNDED"],
  CANCELLED: [],
  // Terminal
  EXPIRED: [],
  // Terminal
  FAILED: [],
  // Terminal
  REFUNDED: []
  // Terminal
};
var LEGAL_ATTEMPT_TRANSITIONS = {
  PENDING: ["AWAITING_PAYMENT", "UNDER_REVIEW", "PROCESSING", "PAID", "FAILED", "EXPIRED", "CANCELLED"],
  AWAITING_PAYMENT: ["UNDER_REVIEW", "PROCESSING", "PAID", "FAILED", "EXPIRED", "CANCELLED", "UNDERPAID", "OVERPAID"],
  UNDER_REVIEW: ["PAID", "FAILED", "EXPIRED", "CANCELLED"],
  PROCESSING: ["UNDER_REVIEW", "PAID", "FAILED", "EXPIRED", "CANCELLED", "UNDERPAID", "OVERPAID"],
  UNDERPAID: ["PAID", "FAILED", "EXPIRED", "CANCELLED"],
  // Allows subsequent manual top-up settlement
  OVERPAID: ["PAID", "FAILED", "CANCELLED"],
  PAID: [],
  // Terminal
  FAILED: [],
  // Terminal
  EXPIRED: [],
  // Terminal
  CANCELLED: []
  // Terminal
};
function canTransitionOrder(from, to) {
  if (from === to) return true;
  return LEGAL_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}
function assertOrderTransition(from, to) {
  if (!canTransitionOrder(from, to)) {
    throw new InvalidOrderTransitionError(from, to);
  }
}
function canTransitionAttempt(from, to) {
  if (from === to) return true;
  return LEGAL_ATTEMPT_TRANSITIONS[from]?.includes(to) ?? false;
}
function assertAttemptTransition(from, to) {
  if (!canTransitionAttempt(from, to)) {
    throw new InvalidAttemptTransitionError(from, to);
  }
}

// src/lib/payments/verification-proof.ts
var import_crypto = __toESM(require("crypto"));
var SERVER_PROOF_SECRET = process.env.PAYMENT_INTERNAL_PROOF_SECRET || process.env.PAYMENT_PROOF_HMAC_SECRET || (process.env.NODE_ENV === "production" ? import_crypto.default.randomBytes(32).toString("hex") : "edclipse_core_dev_test_proof_secret_2026_unforgeable");
function verifyPaymentProofAuthenticity(proof, expectations = {}) {
  if (!proof) {
    return {
      isValid: false,
      code: "MISSING_VERIFICATION_PROOF",
      error: "Untrusted payment confirmation: Cryptographic verification proof is missing."
    };
  }
  if (proof.signatureVerified !== true) {
    return {
      isValid: false,
      code: "PROOF_NOT_VERIFIED",
      error: "Untrusted payment confirmation: Verification proof explicitly indicates unverified signature."
    };
  }
  if (!proof.proofSignature || typeof proof.proofSignature !== "string") {
    return {
      isValid: false,
      code: "MISSING_PROOF_SIGNATURE",
      error: "Untrusted payment confirmation: Verification proof lacks authoritative HMAC signature (plain boolean flags rejected)."
    };
  }
  const isoTimestamp = proof.verifiedAt instanceof Date ? proof.verifiedAt.toISOString() : new Date(proof.verifiedAt).toISOString();
  const preimage = [
    proof.provider,
    proof.providerPaymentId,
    proof.orderNumber,
    (proof.amountMinor ?? 0).toString(),
    (proof.currency || "").toUpperCase(),
    proof.authoritativeSource,
    isoTimestamp
  ].join(":::");
  const expectedSignature = import_crypto.default.createHmac("sha256", SERVER_PROOF_SECRET).update(preimage).digest("hex");
  const proofSigBuf = Buffer.from(proof.proofSignature, "hex");
  const expectedSigBuf = Buffer.from(expectedSignature, "hex");
  if (proofSigBuf.length !== expectedSigBuf.length || !import_crypto.default.timingSafeEqual(proofSigBuf, expectedSigBuf)) {
    return {
      isValid: false,
      code: "FORGED_PROOF_SIGNATURE",
      error: "Security breach blocked: Verification proof signature does not match server authority (forged proof rejected)."
    };
  }
  if (expectations.expectedProvider && proof.provider !== expectations.expectedProvider) {
    return {
      isValid: false,
      code: "PROOF_PROVIDER_MISMATCH",
      error: `Proof provider "${proof.provider}" does not match target attempt provider "${expectations.expectedProvider}".`
    };
  }
  if (expectations.expectedProviderPaymentId && proof.providerPaymentId !== expectations.expectedProviderPaymentId) {
    return {
      isValid: false,
      code: "PROOF_TRANSACTION_MISMATCH",
      error: `Proof transaction ID "${proof.providerPaymentId}" does not match target attempt transaction ID "${expectations.expectedProviderPaymentId}".`
    };
  }
  if (expectations.expectedOrderNumber && proof.orderNumber !== expectations.expectedOrderNumber) {
    return {
      isValid: false,
      code: "PROOF_ORDER_MISMATCH",
      error: `Proof order number "${proof.orderNumber}" does not match target order "${expectations.expectedOrderNumber}".`
    };
  }
  if (typeof expectations.expectedAmountMinor === "number" && proof.amountMinor !== expectations.expectedAmountMinor) {
    return {
      isValid: false,
      code: "PROOF_AMOUNT_MISMATCH",
      error: `Proof amount "${proof.amountMinor}" does not match target paid amount "${expectations.expectedAmountMinor}".`
    };
  }
  if (expectations.expectedCurrency && proof.currency.toUpperCase() !== expectations.expectedCurrency.toUpperCase()) {
    return {
      isValid: false,
      code: "PROOF_CURRENCY_MISMATCH",
      error: `Proof currency "${proof.currency}" does not match target currency "${expectations.expectedCurrency}".`
    };
  }
  return { isValid: true };
}

// src/lib/payments/fulfillment-service-5-0.ts
async function fulfillConfirmedPayment(params, client = prisma) {
  const { orderId, paymentAttemptId, paidAmountMinor, paidCurrency, confirmedBy } = params;
  const now = /* @__PURE__ */ new Date();
  const runFulfillment = async (tx) => {
    try {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    } catch {
    }
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        user: true,
        course: true,
        tier: true,
        offer: true
      }
    });
    if (!order) {
      return {
        success: false,
        code: "ORDER_NOT_FOUND",
        error: `Order with ID "${orderId}" was not found.`,
        orderId,
        orderNumber: "",
        orderStatus: "FAILED"
      };
    }
    if (order.status === "PAID" || order.status === "FULFILLED") {
      return {
        success: true,
        alreadyFulfilled: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderStatus: order.status
      };
    }
    const isWalletInternal = confirmedBy === "INTERNAL_WALLET";
    const isAdminManual = confirmedBy === "ADMIN";
    const isExternalConfirmation = confirmedBy === "WEBHOOK" || confirmedBy === "RECONCILIATION";
    if (isExternalConfirmation) {
      const proofCheck = verifyPaymentProofAuthenticity(params.verificationProof, {
        expectedOrderNumber: order.orderNumber,
        expectedAmountMinor: paidAmountMinor,
        expectedCurrency: paidCurrency
      });
      if (!proofCheck.isValid) {
        return {
          success: false,
          code: proofCheck.code || "UNTRUSTED_FULFILLMENT_BLOCKED",
          error: proofCheck.error || "Untrusted payment fulfillment rejected: external fulfillment requires server-authoritative cryptographic verification proof.",
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderStatus: order.status
        };
      }
    } else if (!isWalletInternal && !isAdminManual) {
      return {
        success: false,
        code: "UNTRUSTED_FULFILLMENT_BLOCKED",
        error: "Untrusted payment fulfillment rejected: unrecognized confirmation authority.",
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderStatus: order.status
      };
    }
    if (params.isNormalizedByAdapter || typeof params.normalizedFiatAmountMinor === "number") {
      if (!isExternalConfirmation && !isAdminManual) {
        return {
          success: false,
          code: "UNTRUSTED_NORMALIZATION_BLOCKED",
          error: "Untrusted normalization input: arbitrary or unverified callers may not assert adapter normalization.",
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderStatus: order.status
        };
      }
    }
    assertOrderTransition(order.status, "PAID");
    let attemptRecord = null;
    if (paymentAttemptId) {
      attemptRecord = await tx.paymentAttempt.findUnique({
        where: { id: paymentAttemptId }
      });
      if (attemptRecord) {
        if (attemptRecord.orderId !== order.id) {
          return {
            success: false,
            code: "ATTEMPT_ORDER_MISMATCH",
            error: `PaymentAttempt "${paymentAttemptId}" does not belong to Order "${order.id}".`,
            orderId: order.id,
            orderNumber: order.orderNumber,
            orderStatus: order.status
          };
        }
        const isNonFiatRail = attemptRecord.method === "CRYPTO" || attemptRecord.method === "TELEGRAM_STARS";
        if (isExternalConfirmation && params.verificationProof) {
          if (params.verificationProof.provider !== attemptRecord.provider) {
            return {
              success: false,
              code: "PROOF_PROVIDER_MISMATCH",
              error: `Verification proof provider "${params.verificationProof.provider}" does not match attempt provider "${attemptRecord.provider}".`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status
            };
          }
          if (attemptRecord.providerPaymentId && params.verificationProof.providerPaymentId !== attemptRecord.providerPaymentId) {
            return {
              success: false,
              code: "PROOF_TRANSACTION_MISMATCH",
              error: `Verification proof transaction ID "${params.verificationProof.providerPaymentId}" does not match attempt's providerPaymentId "${attemptRecord.providerPaymentId}".`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status
            };
          }
          if (!isNonFiatRail && (params.verificationProof.currency.toUpperCase() !== order.currency.toUpperCase() || attemptRecord.currency.toUpperCase() !== order.currency.toUpperCase())) {
            return {
              success: false,
              code: "PROOF_CURRENCY_MISMATCH",
              error: `Verification proof currency "${params.verificationProof.currency}" does not match order currency "${order.currency}".`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status
            };
          }
        }
        if (params.providerPaymentId && attemptRecord.providerPaymentId && attemptRecord.providerPaymentId !== params.providerPaymentId) {
          return {
            success: false,
            code: "PROVIDER_TRANSACTION_MISMATCH",
            error: `Transaction ID "${params.providerPaymentId}" does not match attempt's providerPaymentId "${attemptRecord.providerPaymentId}".`,
            orderId: order.id,
            orderNumber: order.orderNumber,
            orderStatus: order.status
          };
        }
        assertAttemptTransition(attemptRecord.status, "PAID");
        if (isNonFiatRail && paidCurrency.toUpperCase() !== order.currency.toUpperCase()) {
          const isNormalized = params.isNormalizedByAdapter === true || typeof params.normalizedFiatAmountMinor === "number";
          if (!isNormalized) {
            await tx.paymentAttempt.update({
              where: { id: attemptRecord.id },
              data: {
                status: "FAILED",
                paidAmountMinor,
                paidCurrency,
                failureReason: `Unnormalized non-fiat payment: raw ${paidCurrency} units cannot be compared directly with fiat ${order.currency}. Adapter normalization required.`
              }
            });
            return {
              success: false,
              code: "NON_FIAT_UNNORMALIZED_BLOCKED",
              error: `Non-fiat rail (${attemptRecord.method}) requires authoritative adapter-normalized confirmation. Raw ${paidCurrency} units cannot be compared directly with fiat ${order.currency} minor units.`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status,
              attemptId: attemptRecord.id,
              attemptStatus: "FAILED"
            };
          }
          const effectiveFiatAmount = params.normalizedFiatAmountMinor ?? order.amountMinor;
          if (effectiveFiatAmount < order.amountMinor) {
            await tx.paymentAttempt.update({
              where: { id: attemptRecord.id },
              data: {
                status: "UNDERPAID",
                paidAmountMinor,
                paidCurrency,
                failureReason: `Underpayment: normalized fiat value ${effectiveFiatAmount} is less than order amount ${order.amountMinor}`
              }
            });
            return {
              success: false,
              code: "UNDERPAID_BLOCKED",
              error: `Normalized payment amount ${effectiveFiatAmount} is less than required ${order.amountMinor}. Entitlement not granted.`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status,
              attemptId: attemptRecord.id,
              attemptStatus: "UNDERPAID"
            };
          }
        } else {
          if (paidCurrency.toUpperCase() !== order.currency.toUpperCase()) {
            await tx.paymentAttempt.update({
              where: { id: attemptRecord.id },
              data: {
                status: "FAILED",
                paidAmountMinor,
                paidCurrency,
                failureReason: `Currency mismatch: expected ${order.currency}, received ${paidCurrency}`
              }
            });
            return {
              success: false,
              code: "PROOF_CURRENCY_MISMATCH",
              error: `Payment currency "${paidCurrency}" does not match required order currency "${order.currency}". Entitlement not granted.`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status,
              attemptId: attemptRecord.id,
              attemptStatus: "FAILED"
            };
          }
          const targetRequiredAmount = attemptRecord.amountMinor;
          if (paidAmountMinor < targetRequiredAmount) {
            await tx.paymentAttempt.update({
              where: { id: attemptRecord.id },
              data: {
                status: "UNDERPAID",
                paidAmountMinor,
                paidCurrency,
                failureReason: `Underpayment: expected ${targetRequiredAmount}, received ${paidAmountMinor}`
              }
            });
            return {
              success: false,
              code: "UNDERPAID_BLOCKED",
              error: `Payment amount ${paidAmountMinor} is less than requested ${targetRequiredAmount}. Entitlement not granted.`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status,
              attemptId: attemptRecord.id,
              attemptStatus: "UNDERPAID"
            };
          }
        }
        const isOverpaid = paidAmountMinor > attemptRecord.amountMinor;
        const attemptTargetStatus = isOverpaid ? "OVERPAID" : "PAID";
        await tx.paymentAttempt.update({
          where: { id: attemptRecord.id },
          data: {
            status: attemptTargetStatus,
            paidAmountMinor,
            paidCurrency,
            paidAt: now
          }
        });
      }
    }
    let enrollmentId;
    let subscriptionPeriodId;
    let walletTransactionId;
    if (order.purpose === "COURSE_PURCHASE" && order.courseId) {
      const course = order.course;
      const isLifetime = !course?.accessDurationDays || course.accessDurationDays <= 0;
      const durationDays = isLifetime ? null : course.accessDurationDays;
      const expiresAt = isLifetime ? null : new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1e3);
      const enrollment = await tx.enrollment.upsert({
        where: {
          userId_courseId: {
            userId: order.userId,
            courseId: order.courseId
          }
        },
        create: {
          userId: order.userId,
          courseId: order.courseId,
          enrollmentType: "PAID",
          grantedAt: now,
          expiresAt,
          isUnlimited: isLifetime,
          status: "ACTIVE",
          consumesFreeSlot: false,
          allowanceCost: 0,
          notes: `Purchased via Payments 5.0 (Order ${order.orderNumber})`
        },
        update: {
          enrollmentType: "PAID",
          grantedAt: now,
          expiresAt,
          isUnlimited: isLifetime,
          status: "ACTIVE",
          consumesFreeSlot: false,
          allowanceCost: 0,
          notes: `Reactivated via Payments 5.0 (Order ${order.orderNumber})`
        }
      });
      enrollmentId = enrollment.id;
    } else if (order.purpose === "SUBSCRIPTION_PURCHASE") {
      let durationDays = 30;
      let totalAllowance = 3;
      let baseAllowance = 3;
      let bonusAllowance = 0;
      let offerNameSnapshot = order.productTitleSnapshot || "Membership";
      let bonusLoyalty = 0;
      if (order.offer) {
        durationDays = order.offer.durationDays || 45;
        baseAllowance = order.offer.baseAllowance;
        bonusAllowance = order.offer.bonusAllowance;
        totalAllowance = baseAllowance + bonusAllowance;
        offerNameSnapshot = order.offer.name;
        bonusLoyalty = order.offer.bonusLoyaltyPoints || 0;
      } else if (order.tier) {
        durationDays = order.tier.durationDays || 30;
        const priorTierCount = await tx.subscriptionPeriod.count({
          where: { userId: order.userId, tierId: order.tier.id }
        });
        const isRenewal = priorTierCount > 0;
        const { allowance: resolvedTierAllowance } = resolvePurchaseAllowance(order.tier, isRenewal);
        totalAllowance = order.tier.isUnlimited ? 999 : resolvedTierAllowance;
        baseAllowance = totalAllowance;
        offerNameSnapshot = order.tier.name;
      }
      const activeSub = await tx.subscriptionPeriod.findFirst({
        where: {
          userId: order.userId,
          status: "ACTIVE",
          expiresAt: { gt: now }
        },
        orderBy: { expiresAt: "desc" }
      });
      const isSamePlanRenewal = Boolean(
        activeSub && (order.tierId && activeSub.tierId === order.tierId || order.offerId && activeSub.offerId === order.offerId)
      );
      const startAnchor = isSamePlanRenewal && activeSub ? activeSub.expiresAt : now;
      const expiresAt = new Date(startAnchor.getTime() + durationDays * 24 * 60 * 60 * 1e3);
      const subPeriod = await tx.subscriptionPeriod.create({
        data: {
          userId: order.userId,
          offerId: order.offerId,
          tierId: order.tierId,
          status: "ACTIVE",
          startedAt: startAnchor,
          expiresAt,
          offerNameSnapshot,
          durationDaysSnapshot: durationDays,
          baseAllowanceSnapshot: baseAllowance,
          bonusAllowanceSnapshot: bonusAllowance,
          totalAllowanceSnapshot: totalAllowance,
          priceSnapshot: paidAmountMinor,
          currencySnapshot: paidCurrency,
          source: "PURCHASE",
          notes: `Activated via Payments 5.0 (Order ${order.orderNumber})`
        }
      });
      subscriptionPeriodId = subPeriod.id;
      const userUpdateData = {
        membershipType: order.tier?.isUnlimited ? "UNLIMITED" : "NORMAL",
        membershipExpiresAt: expiresAt,
        isUnlimitedFreeCourses: Boolean(order.tier?.isUnlimited),
        loyaltyPoints: bonusLoyalty > 0 ? { increment: bonusLoyalty } : void 0
      };
      if (!isSamePlanRenewal) {
        userUpdateData.membershipStartedAt = now;
        userUpdateData.freeCourseAllowance = order.tier?.isUnlimited ? 999 : totalAllowance;
      } else if (order.tier?.isUnlimited) {
        userUpdateData.freeCourseAllowance = 999;
      }
      await tx.user.update({
        where: { id: order.userId },
        data: userUpdateData
      });
    } else if (order.purpose === "WALLET_TOP_UP") {
      const creditRes = await creditUserWallet({
        userId: order.userId,
        amountMinor: paidAmountMinor,
        currency: paidCurrency,
        type: "PAYMENT_CREDIT",
        source: confirmedBy,
        description: `Wallet top-up (Order ${order.orderNumber})`,
        tx
      });
      walletTransactionId = creditRes.id;
    }
    const existingLegacy = await tx.payment.findFirst({
      where: {
        OR: [
          { orderId: order.id },
          { orderNumber: order.orderNumber }
        ]
      }
    });
    let legacyPayment;
    if (existingLegacy) {
      legacyPayment = await tx.payment.update({
        where: { id: existingLegacy.id },
        data: {
          orderId: order.id,
          paymentAttemptId: attemptRecord?.id || existingLegacy.paymentAttemptId,
          amountMinor: paidAmountMinor,
          currency: paidCurrency,
          status: "VERIFIED",
          paymentMethod: attemptRecord?.method || existingLegacy.paymentMethod || "EXTERNAL",
          externalReference: attemptRecord?.providerPaymentId || existingLegacy.externalReference || order.orderNumber,
          notes: existingLegacy.notes ? `${existingLegacy.notes} | Fulfilled via Payments 5.0 (Confirmed by: ${confirmedBy})` : `Fulfilled via Payments 5.0 (Confirmed by: ${confirmedBy})`,
          verifiedAt: now
        }
      });
    } else {
      legacyPayment = await tx.payment.create({
        data: {
          userId: order.userId,
          courseId: order.courseId,
          tierId: order.tierId,
          offerId: order.offerId,
          orderId: order.id,
          paymentAttemptId: attemptRecord?.id || null,
          orderNumber: order.orderNumber,
          amountMinor: paidAmountMinor,
          currency: paidCurrency,
          pricingRegion: order.pricingRegion,
          regionalRuleSnapshot: order.regionalRuleSnapshot,
          purpose: order.purpose,
          status: "VERIFIED",
          paymentMethod: attemptRecord?.method || "EXTERNAL",
          externalReference: attemptRecord?.providerPaymentId || order.orderNumber,
          notes: `Fulfilled via Payments 5.0 (Confirmed by: ${confirmedBy})`,
          verifiedAt: now
        }
      });
    }
    if (order.purpose === "SUBSCRIPTION_PURCHASE" && subscriptionPeriodId) {
      await qualifyReferralForSubscriptionPurchase(tx, {
        referredUserId: order.userId,
        paymentId: legacyPayment.id,
        subscriptionPeriodId
      });
    }
    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: {
        status: "FULFILLED",
        paidAt: now,
        fulfilledAt: now
      }
    });
    await createAuditLog({
      action: "ORDER_FULFILLED",
      userId: order.userId,
      adminId: params.confirmedByActorId || null,
      courseId: order.courseId || void 0,
      client: tx,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        purpose: order.purpose,
        amountMinor: paidAmountMinor,
        currency: paidCurrency,
        confirmedBy,
        attemptId: attemptRecord?.id || null,
        enrollmentId,
        subscriptionPeriodId,
        walletTransactionId,
        legacyPaymentId: legacyPayment.id
      }
    });
    return {
      success: true,
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.orderNumber,
      orderStatus: updatedOrder.status,
      attemptId: attemptRecord?.id,
      attemptStatus: "PAID",
      enrollmentId,
      subscriptionPeriodId,
      walletTransactionId,
      legacyPaymentId: legacyPayment.id
    };
  };
  const ownsTransaction = typeof client.$transaction === "function";
  const executeFulfillment = async () => {
    if (ownsTransaction) {
      return await client.$transaction(runFulfillment);
    } else {
      return await runFulfillment(client);
    }
  };
  return await executeFulfillment().then(async (result) => {
    if (ownsTransaction && result.success && result.subscriptionPeriodId) {
      try {
        const order = await prisma.order.findUnique({
          where: { id: result.orderId },
          select: { userId: true }
        });
        if (order?.userId) {
          await syncUserMembership(order.userId);
        }
      } catch (err) {
        console.error("[Payments 5.0] syncUserMembership error after fulfillment:", err);
      }
    }
    return result;
  });
}

// src/lib/payments/dlq-worker.ts
var import_contracts3 = __toESM(require_dist());

// src/lib/payments/dlq-service.ts
init_db();
var import_contracts2 = __toESM(require_dist());
function sanitizeDiagnosticText(text) {
  if (!text) return "";
  let sanitized = String(text);
  sanitized = sanitized.replace(/(bearer\s+)[a-zA-Z0-9_\-\.]{10,}/gi, "$1[REDACTED]");
  sanitized = sanitized.replace(/(key=|secret=|password=|token=)[^\s&]+/gi, "$1[REDACTED]");
  sanitized = sanitized.replace(/at\s+.*\(.*:\d+:\d+\)/g, "[STACK_TRACE_REDACTED]");
  sanitized = sanitized.replace(/\b(?:\d[ -]*?){13,19}\b/g, "[CARD_REDACTED]");
  return sanitized.slice(0, 1e3);
}
function calculateJitteredBackoffSeconds(attempt, baseDelaySec = 30, maxDelaySec = 7200) {
  const nominal = (0, import_contracts2.calculateDLQRetryDelaySeconds)(attempt, baseDelaySec, maxDelaySec);
  if (nominal <= 0) return 0;
  const randomFactor = 0.5 + Math.random() * 0.5;
  const jittered = Math.floor(nominal * randomFactor);
  return Math.max(1, Math.min(jittered, maxDelaySec));
}

// src/lib/payments/dlq-worker.ts
var isNonPostgresTestMockError = (lockErr) => process.env.NODE_ENV === "test" && (String(lockErr?.message || "").includes("sqlite") || String(lockErr?.message || "").includes("SQLite") || String(lockErr?.message || "").includes("syntax error"));
var DLQWorker = class {
  workerId;
  batchSize;
  leaseDurationMs;
  constructor(options) {
    this.workerId = options.workerId;
    this.batchSize = Math.max(1, Math.min(50, options.batchSize || 10));
    this.leaseDurationMs = options.leaseDurationMs || 3e5;
  }
  /**
   * Concurrency-safe job claiming with PostgreSQL FOR UPDATE SKIP LOCKED
   * and crash recovery for expired leases.
   */
  async claimEligibleJobs() {
    const now = /* @__PURE__ */ new Date();
    const leaseCutoff = new Date(now.getTime() - this.leaseDurationMs);
    return await prisma.$transaction(async (tx) => {
      let candidateIds = [];
      try {
        const rows = await tx.$queryRaw`
          SELECT id FROM "PaymentDeadLetterJob"
          WHERE (
            ("state" IN ('PENDING', 'RETRYING') AND ("nextRetryAt" IS NULL OR "nextRetryAt" <= ${now}))
            OR
            ("state" = 'PROCESSING' AND "lastAttemptAt" <= ${leaseCutoff})
          )
          ORDER BY "nextRetryAt" ASC NULLS FIRST
          LIMIT ${this.batchSize}
          FOR UPDATE SKIP LOCKED
        `;
        candidateIds = rows.map((r) => r.id);
      } catch (lockErr) {
        if (!isNonPostgresTestMockError(lockErr)) {
          throw lockErr;
        }
        const fallbackCandidates = await tx.paymentDeadLetterJob.findMany({
          where: {
            OR: [
              {
                state: { in: ["PENDING", "RETRYING"] },
                OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }]
              },
              {
                state: "PROCESSING",
                lastAttemptAt: { lte: leaseCutoff }
              }
            ]
          },
          take: this.batchSize,
          select: { id: true }
        });
        candidateIds = fallbackCandidates.map((c) => c.id);
      }
      if (candidateIds.length === 0) {
        return [];
      }
      await tx.paymentDeadLetterJob.updateMany({
        where: { id: { in: candidateIds } },
        data: {
          state: "PROCESSING",
          lastAttemptAt: now
        }
      });
      return candidateIds;
    });
  }
  /**
   * Processes a single claimed dead-letter queue job under strict financial verification guards.
   */
  async processJob(jobId) {
    const now = /* @__PURE__ */ new Date();
    const job = await prisma.paymentDeadLetterJob.findUnique({
      where: { id: jobId },
      include: { order: true }
    });
    if (!job) {
      return { jobId, outcome: "QUARANTINED", errorCode: "JOB_NOT_FOUND" };
    }
    if (job.state !== "PROCESSING") {
      return { jobId, outcome: "QUARANTINED", errorCode: "INVALID_STATE" };
    }
    let payload;
    try {
      payload = JSON.parse(job.payloadJson);
    } catch {
      await this.quarantineJob(
        job,
        "MALFORMED_PAYLOAD_JSON",
        "BUSINESS_REJECTION",
        "Payload JSON could not be parsed."
      );
      return { jobId, outcome: "QUARANTINED", errorCode: "MALFORMED_PAYLOAD_JSON" };
    }
    const payloadValidation = (0, import_contracts3.validateAllowlistedDLQPayload)(payload);
    if (!payloadValidation.valid) {
      await this.quarantineJob(
        job,
        "INVALID_ALLOWLISTED_PAYLOAD",
        "BUSINESS_REJECTION",
        `Payload violated allowlist: ${payloadValidation.errors.join("; ")}`
      );
      return { jobId, outcome: "QUARANTINED", errorCode: "INVALID_ALLOWLISTED_PAYLOAD" };
    }
    if (!payload.paymentProofHmac || !job.order) {
      await this.quarantineJob(
        job,
        "MISSING_CRYPTOGRAPHIC_PROOF",
        "BUSINESS_REJECTION",
        "DLQ job lacks required unforgeable cryptographic payment proof HMAC."
      );
      return { jobId, outcome: "QUARANTINED", errorCode: "MISSING_CRYPTOGRAPHIC_PROOF" };
    }
    if (payload.orderId !== job.order.id) {
      await this.quarantineJob(
        job,
        "ORDER_IDENTITY_MISMATCH",
        "BUSINESS_REJECTION",
        `Payload order ID (${payload.orderId}) does not match job order ID (${job.order.id}).`
      );
      return { jobId, outcome: "QUARANTINED", errorCode: "ORDER_IDENTITY_MISMATCH" };
    }
    const proof = {
      signatureVerified: true,
      provider: payload.provider,
      providerPaymentId: payload.providerPaymentId,
      orderNumber: job.order.orderNumber,
      amountMinor: Number(payload.amountMinor),
      currency: payload.currency.toUpperCase(),
      verifiedAt: new Date(payload.verifiedAt),
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
      proofSignature: payload.paymentProofHmac
    };
    const proofVerification = verifyPaymentProofAuthenticity(proof, {
      expectedProvider: payload.provider,
      expectedProviderPaymentId: payload.providerPaymentId,
      expectedOrderNumber: job.order.orderNumber,
      expectedAmountMinor: Number(payload.amountMinor),
      expectedCurrency: payload.currency.toUpperCase()
    });
    if (!proofVerification.isValid) {
      await this.quarantineJob(
        job,
        "UNAUTHENTICATED_PAYMENT_PROOF",
        "BUSINESS_REJECTION",
        `Cryptographic proof HMAC verification failed: ${proofVerification.error || "Forged or tampered proof"}`
      );
      return { jobId, outcome: "QUARANTINED", errorCode: "UNAUTHENTICATED_PAYMENT_PROOF" };
    }
    try {
      const confirmedBy = payload.eventType === "RECONCILIATION_SYNC" ? "RECONCILIATION" : "WEBHOOK";
      const txResult = await prisma.$transaction(async (tx) => {
        let currentJobState;
        let currentLastAttemptAt;
        let currentAttempts = job.attempts;
        try {
          const lockedRows = await tx.$queryRaw`
            SELECT id, state, "lastAttemptAt", attempts
            FROM "PaymentDeadLetterJob"
            WHERE id = ${job.id}
            FOR UPDATE
          `;
          if (lockedRows && lockedRows.length > 0) {
            currentJobState = lockedRows[0].state;
            currentLastAttemptAt = lockedRows[0].lastAttemptAt ? new Date(lockedRows[0].lastAttemptAt) : void 0;
            currentAttempts = Number(lockedRows[0].attempts);
          }
        } catch (lockErr) {
          if (!isNonPostgresTestMockError(lockErr)) {
            throw lockErr;
          }
          const fallbackJob = await tx.paymentDeadLetterJob.findUnique({
            where: { id: job.id },
            select: { state: true, lastAttemptAt: true, attempts: true }
          });
          if (fallbackJob) {
            currentJobState = fallbackJob.state;
            currentLastAttemptAt = fallbackJob.lastAttemptAt || void 0;
            currentAttempts = fallbackJob.attempts;
          }
        }
        if (currentJobState !== "PROCESSING") {
          return {
            fenced: true,
            errorCode: "LEASE_FENCING_REVOKED",
            error: `DLQ job state is no longer PROCESSING (current state: ${currentJobState})`
          };
        }
        const leaseExpired = currentLastAttemptAt && Date.now() - currentLastAttemptAt.getTime() > this.leaseDurationMs;
        if (!job.lastAttemptAt || !currentLastAttemptAt || Math.abs(currentLastAttemptAt.getTime() - new Date(job.lastAttemptAt).getTime()) > 1e3 || leaseExpired) {
          return {
            fenced: true,
            errorCode: "LEASE_FENCING_REVOKED",
            error: "DLQ job lease was reclaimed or expired before fulfillment"
          };
        }
        const fulfillmentResult = await fulfillConfirmedPayment(
          {
            orderId: payload.orderId,
            paymentAttemptId: payload.paymentAttemptId,
            providerPaymentId: payload.providerPaymentId,
            paidAmountMinor: Number(payload.amountMinor),
            paidCurrency: payload.currency.toUpperCase(),
            verificationProof: proof,
            confirmedBy,
            confirmedByActorId: `worker:${this.workerId}`,
            metadata: {
              dlqJobId: job.id,
              attemptNumber: currentAttempts + 1,
              recoveredVia: "DLQ_WORKER",
              fencingToken: job.lastAttemptAt.toISOString()
            }
          },
          tx
        );
        if (!fulfillmentResult.success) {
          return {
            fenced: false,
            fulfillmentResult
          };
        }
        await tx.paymentDeadLetterJob.update({
          where: { id: job.id },
          data: {
            state: "RESOLVED",
            attempts: currentAttempts + 1,
            lastAttemptAt: now,
            resolvedAt: now,
            resolutionNotes: fulfillmentResult.alreadyFulfilled ? "Order was already fulfilled. DLQ job closed." : "Successfully recovered and fulfilled via DLQ background worker.",
            nextRetryAt: null,
            lastError: null
          }
        });
        return {
          fenced: false,
          fulfillmentResult
        };
      });
      if (txResult.fenced) {
        return { jobId, outcome: "QUARANTINED", errorCode: txResult.errorCode };
      }
      if (txResult.fulfillmentResult && txResult.fulfillmentResult.success) {
        return { jobId, outcome: "RESOLVED" };
      } else {
        return await this.handleFailedAttempt(
          job,
          txResult.fulfillmentResult?.code || "FULFILLMENT_FAILED",
          txResult.fulfillmentResult?.error || "Fulfillment returned failure."
        );
      }
    } catch (err) {
      return await this.handleFailedAttempt(
        job,
        err.code || "WORKER_EXECUTION_ERROR",
        err.message || "Unexpected exception during worker fulfillment."
      );
    }
  }
  async handleFailedAttempt(job, errorCode, errorMessage) {
    const newAttempts = job.attempts + 1;
    const now = /* @__PURE__ */ new Date();
    const sanitizedError = sanitizeDiagnosticText(errorMessage);
    const isPermanentRejection = errorCode === "ORDER_NOT_FOUND" || errorCode === "INVALID_ORDER_STATUS" || errorCode === "ATTEMPT_NOT_FOUND" || errorCode === "CURRENCY_MISMATCH" || errorCode === "UNAUTHENTICATED_PAYMENT_PROOF" || errorCode === "UNDERPAID_SETTLEMENT_BLOCKED";
    if (newAttempts >= job.maxAttempts || isPermanentRejection) {
      const updateRes2 = await prisma.paymentDeadLetterJob.updateMany({
        where: {
          id: job.id,
          state: "PROCESSING",
          lastAttemptAt: job.lastAttemptAt
        },
        data: {
          state: "EXHAUSTED_QUARANTINED",
          attempts: newAttempts,
          lastAttemptAt: now,
          nextRetryAt: null,
          errorCode,
          errorCategory: isPermanentRejection ? "BUSINESS_REJECTION" : "TRANSIENT_INFRASTRUCTURE",
          lastError: sanitizedError
        }
      });
      if (updateRes2.count === 0) {
        return { jobId: job.id, outcome: "QUARANTINED", errorCode: "LEASE_FENCING_REVOKED" };
      }
      return { jobId: job.id, outcome: "QUARANTINED", errorCode };
    }
    const delaySec = calculateJitteredBackoffSeconds(newAttempts);
    const nextRetryAt = new Date(now.getTime() + delaySec * 1e3);
    const updateRes = await prisma.paymentDeadLetterJob.updateMany({
      where: {
        id: job.id,
        state: "PROCESSING",
        lastAttemptAt: job.lastAttemptAt
      },
      data: {
        state: "RETRYING",
        attempts: newAttempts,
        lastAttemptAt: now,
        nextRetryAt,
        errorCode,
        errorCategory: "TRANSIENT_INFRASTRUCTURE",
        lastError: sanitizedError
      }
    });
    if (updateRes.count === 0) {
      return { jobId: job.id, outcome: "QUARANTINED", errorCode: "LEASE_FENCING_REVOKED" };
    }
    return { jobId: job.id, outcome: "RETRYING", errorCode };
  }
  async quarantineJob(job, errorCode, errorCategory, errorMessage) {
    const now = /* @__PURE__ */ new Date();
    await prisma.paymentDeadLetterJob.updateMany({
      where: {
        id: job.id,
        state: "PROCESSING",
        lastAttemptAt: job.lastAttemptAt
      },
      data: {
        state: "EXHAUSTED_QUARANTINED",
        attempts: job.attempts + 1,
        lastAttemptAt: now,
        nextRetryAt: null,
        errorCode,
        errorCategory,
        lastError: sanitizeDiagnosticText(errorMessage)
      }
    });
  }
  /**
   * Executes a bounded worker pass: claims eligible jobs, processes each sequentially or bounded-parallel,
   * and aggregates outcomes.
   */
  async runOnce() {
    const claimedJobIds = await this.claimEligibleJobs();
    const results = [];
    for (const jobId of claimedJobIds) {
      const outcome = await this.processJob(jobId);
      results.push(outcome);
    }
    return {
      workerId: this.workerId,
      claimedJobsCount: claimedJobIds.length,
      processedCount: results.length,
      succeededCount: results.filter((r) => r.outcome === "RESOLVED").length,
      failedCount: results.filter((r) => r.outcome === "RETRYING").length,
      quarantinedCount: results.filter((r) => r.outcome === "QUARANTINED").length,
      jobsProcessed: results
    };
  }
};

// scripts/dlq_worker_args.ts
function resolveBatchSize(argv = process.argv.slice(2), env = process.env) {
  let explicitValue = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--batch-size") {
      if (i + 1 >= argv.length) {
        throw new Error("Missing value for --batch-size argument.");
      }
      const nextArg = argv[i + 1];
      if (nextArg.startsWith("--")) {
        throw new Error("Missing value for --batch-size argument.");
      }
      explicitValue = nextArg;
      i++;
    } else if (arg.startsWith("--batch-size=")) {
      const val = arg.slice("--batch-size=".length);
      if (val.trim() === "") {
        throw new Error("Missing value for --batch-size argument.");
      }
      explicitValue = val;
    }
  }
  if (explicitValue !== null) {
    const trimmed = explicitValue.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      throw new Error(
        `Invalid --batch-size "${explicitValue}". Must be an integer between 1 and 50.`
      );
    }
    const n = parseInt(trimmed, 10);
    if (!Number.isFinite(n) || n < 1 || n > 50) {
      throw new Error(
        `--batch-size out of range (${n}). Must be an integer between 1 and 50.`
      );
    }
    return n;
  }
  const envVal = env.DLQ_WORKER_BATCH_SIZE;
  if (envVal !== void 0 && envVal.trim() !== "") {
    const trimmed = envVal.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      throw new Error(
        `Invalid DLQ_WORKER_BATCH_SIZE "${envVal}". Must be an integer between 1 and 50.`
      );
    }
    const n = parseInt(trimmed, 10);
    if (!Number.isFinite(n) || n < 1 || n > 50) {
      throw new Error(
        `DLQ_WORKER_BATCH_SIZE out of range (${n}). Must be an integer between 1 and 50.`
      );
    }
    return n;
  }
  return 10;
}

// scripts/run_dlq_worker.ts
var import_os = __toESM(require("os"));
var batchSize;
try {
  batchSize = resolveBatchSize(process.argv.slice(2), process.env);
} catch (err) {
  console.error(`[DLQ Worker] Error: ${err.message}`);
  process.exit(1);
}
if (process.env.DLQ_WORKER_ENABLED !== "true") {
  console.log(
    `[DLQ Worker] Disabled by default. DLQ_WORKER_ENABLED is not set to "true". Execution skipped.`
  );
  process.exit(0);
}
var proofSecret = process.env.PAYMENT_PROOF_HMAC_SECRET || process.env.PAYMENT_INTERNAL_PROOF_SECRET;
if (!proofSecret) {
  console.error(
    `[DLQ Worker] Error: PAYMENT_PROOF_HMAC_SECRET or PAYMENT_INTERNAL_PROOF_SECRET must be configured in environment. Refusing to claim or process DLQ jobs.`
  );
  process.exit(1);
}
function parsePositiveInt(val, defaultVal) {
  if (!val) return defaultVal;
  const n = parseInt(val, 10);
  return Number.isFinite(n) && n > 0 ? n : defaultVal;
}
var workerId = process.env.DLQ_WORKER_ID || `dlq-worker-${import_os.default.hostname()}-${process.pid}`;
var leaseDurationMs = Math.max(
  6e4,
  parsePositiveInt(process.env.DLQ_WORKER_LEASE_MS, 3e5)
);
var isStrict = process.argv.includes("--strict") || process.env.DLQ_WORKER_STRICT_EXIT === "true";
var isDaemon = process.argv.includes("--daemon") || process.env.DLQ_WORKER_DAEMON === "true";
var pollIntervalMs = Math.max(
  2e3,
  parsePositiveInt(process.env.DLQ_WORKER_POLL_INTERVAL_MS, 1e4)
);
var worker = new DLQWorker({
  workerId,
  batchSize,
  leaseDurationMs
});
var isShuttingDown = false;
async function executePass() {
  const startTime = Date.now();
  console.log(
    `[DLQ Worker] [${(/* @__PURE__ */ new Date()).toISOString()}] Worker "${workerId}" starting job processing pass (batch size: ${batchSize})...`
  );
  try {
    const result = await worker.runOnce();
    const durationMs = Date.now() - startTime;
    console.log(
      `[DLQ Worker] Pass complete in ${durationMs}ms: claimed=${result.claimedJobsCount}, resolved=${result.succeededCount}, retrying=${result.failedCount}, quarantined=${result.quarantinedCount}.`
    );
    return result;
  } catch (err) {
    console.error(`[DLQ Worker] Fatal error during processing pass:`, err.message || err);
    return null;
  }
}
async function main() {
  console.log(`[DLQ Worker] Initialized: workerId="${workerId}", batchSize=${batchSize}, isDaemon=${isDaemon}`);
  if (!isDaemon) {
    const res = await executePass();
    if (!res) {
      process.exit(1);
    }
    if (isStrict && (res.failedCount > 0 || res.quarantinedCount > 0)) {
      console.error(
        `[DLQ Worker] [STRICT_FAILURE] Pass completed with unresolved jobs: retrying=${res.failedCount}, quarantined=${res.quarantinedCount}. Exiting with code 2.`
      );
      process.exit(2);
    }
    process.exit(0);
  }
  let wakeSleep = null;
  let sleepTimer = null;
  const handleShutdown = (signal) => {
    console.log(`[DLQ Worker] Received ${signal}. Initiating graceful shutdown...`);
    isShuttingDown = true;
    if (wakeSleep) {
      if (sleepTimer) clearTimeout(sleepTimer);
      wakeSleep();
    }
  };
  process.on("SIGINT", () => handleShutdown("SIGINT"));
  process.on("SIGTERM", () => handleShutdown("SIGTERM"));
  while (!isShuttingDown) {
    await executePass();
    if (!isShuttingDown) {
      await new Promise((resolve) => {
        wakeSleep = resolve;
        sleepTimer = setTimeout(() => {
          wakeSleep = null;
          sleepTimer = null;
          resolve();
        }, pollIntervalMs);
      });
      wakeSleep = null;
    }
  }
  console.log(`[DLQ Worker] Worker stopped cleanly.`);
  process.exit(0);
}
main().catch((err) => {
  console.error(`[DLQ Worker] Unhandled exception in main:`, err);
  process.exit(1);
});
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  resolveBatchSize
});
/*! Bundled license information:

react/cjs/react.production.js:
  (**
   * @license React
   * react.production.js
   *
   * Copyright (c) Meta Platforms, Inc. and affiliates.
   *
   * This source code is licensed under the MIT license found in the
   * LICENSE file in the root directory of this source tree.
   *)

react/cjs/react.development.js:
  (**
   * @license React
   * react.development.js
   *
   * Copyright (c) Meta Platforms, Inc. and affiliates.
   *
   * This source code is licensed under the MIT license found in the
   * LICENSE file in the root directory of this source tree.
   *)
*/
