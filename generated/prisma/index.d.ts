
/**
 * Client
**/

import * as runtime from './runtime/client.js';
import $Types = runtime.Types // general types
import $Public = runtime.Types.Public
import $Utils = runtime.Types.Utils
import $Extensions = runtime.Types.Extensions
import $Result = runtime.Types.Result

export type PrismaPromise<T> = $Public.PrismaPromise<T>


/**
 * Model DeveloperApplication
 * 
 */
export type DeveloperApplication = $Result.DefaultSelection<Prisma.$DeveloperApplicationPayload>

/**
 * ##  Prisma Client ʲˢ
 *
 * Type-safe database client for TypeScript & Node.js
 * @example
 * ```
 * const prisma = new PrismaClient({
 *   adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL })
 * })
 * // Fetch zero or more DeveloperApplications
 * const developerApplications = await prisma.developerApplication.findMany()
 * ```
 *
 *
 * Read more in our [docs](https://pris.ly/d/client).
 */
export class PrismaClient<
  ClientOptions extends Prisma.PrismaClientOptions = Prisma.PrismaClientOptions,
  const U = 'log' extends keyof ClientOptions ? ClientOptions['log'] extends Array<Prisma.LogLevel | Prisma.LogDefinition> ? Prisma.GetEvents<ClientOptions['log']> : never : never,
  ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs
> {
  [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['other'] }

    /**
   * ##  Prisma Client ʲˢ
   *
   * Type-safe database client for TypeScript & Node.js
   * @example
   * ```
   * const prisma = new PrismaClient({
   *   adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL })
   * })
   * // Fetch zero or more DeveloperApplications
   * const developerApplications = await prisma.developerApplication.findMany()
   * ```
   *
   *
   * Read more in our [docs](https://pris.ly/d/client).
   */

  constructor(optionsArg ?: Prisma.Subset<ClientOptions, Prisma.PrismaClientOptions>);
  $on<V extends U>(eventType: V, callback: (event: V extends 'query' ? Prisma.QueryEvent : Prisma.LogEvent) => void): PrismaClient;

  /**
   * Connect with the database
   */
  $connect(): $Utils.JsPromise<void>;

  /**
   * Disconnect from the database
   */
  $disconnect(): $Utils.JsPromise<void>;

/**
   * Executes a prepared raw query and returns the number of affected rows.
   * @example
   * ```
   * const result = await prisma.$executeRaw`UPDATE User SET cool = ${true} WHERE email = ${'user@email.com'};`
   * ```
   *
   * Read more in our [docs](https://pris.ly/d/raw-queries).
   */
  $executeRaw<T = unknown>(query: TemplateStringsArray | Prisma.Sql, ...values: any[]): Prisma.PrismaPromise<number>;

  /**
   * Executes a raw query and returns the number of affected rows.
   * Susceptible to SQL injections, see documentation.
   * @example
   * ```
   * const result = await prisma.$executeRawUnsafe('UPDATE User SET cool = $1 WHERE email = $2 ;', true, 'user@email.com')
   * ```
   *
   * Read more in our [docs](https://pris.ly/d/raw-queries).
   */
  $executeRawUnsafe<T = unknown>(query: string, ...values: any[]): Prisma.PrismaPromise<number>;

  /**
   * Performs a prepared raw query and returns the `SELECT` data.
   * @example
   * ```
   * const result = await prisma.$queryRaw`SELECT * FROM User WHERE id = ${1} OR email = ${'user@email.com'};`
   * ```
   *
   * Read more in our [docs](https://pris.ly/d/raw-queries).
   */
  $queryRaw<T = unknown>(query: TemplateStringsArray | Prisma.Sql, ...values: any[]): Prisma.PrismaPromise<T>;

  /**
   * Performs a raw query and returns the `SELECT` data.
   * Susceptible to SQL injections, see documentation.
   * @example
   * ```
   * const result = await prisma.$queryRawUnsafe('SELECT * FROM User WHERE id = $1 OR email = $2;', 1, 'user@email.com')
   * ```
   *
   * Read more in our [docs](https://pris.ly/d/raw-queries).
   */
  $queryRawUnsafe<T = unknown>(query: string, ...values: any[]): Prisma.PrismaPromise<T>;


  /**
   * Allows the running of a sequence of read/write operations that are guaranteed to either succeed or fail as a whole.
   * @example
   * ```
   * const [george, bob, alice] = await prisma.$transaction([
   *   prisma.user.create({ data: { name: 'George' } }),
   *   prisma.user.create({ data: { name: 'Bob' } }),
   *   prisma.user.create({ data: { name: 'Alice' } }),
   * ])
   * ```
   * 
   * Read more in our [docs](https://www.prisma.io/docs/orm/prisma-client/queries/transactions).
   */
  $transaction<P extends Prisma.PrismaPromise<any>[]>(arg: [...P], options?: { maxWait?: number, timeout?: number, isolationLevel?: Prisma.TransactionIsolationLevel }): $Utils.JsPromise<runtime.Types.Utils.UnwrapTuple<P>>

  $transaction<R>(fn: (prisma: Omit<PrismaClient, runtime.ITXClientDenyList>) => $Utils.JsPromise<R>, options?: { maxWait?: number, timeout?: number, isolationLevel?: Prisma.TransactionIsolationLevel }): $Utils.JsPromise<R>

  $extends: $Extensions.ExtendsHook<"extends", Prisma.TypeMapCb<ClientOptions>, ExtArgs, $Utils.Call<Prisma.TypeMapCb<ClientOptions>, {
    extArgs: ExtArgs
  }>>

      /**
   * `prisma.developerApplication`: Exposes CRUD operations for the **DeveloperApplication** model.
    * Example usage:
    * ```ts
    * // Fetch zero or more DeveloperApplications
    * const developerApplications = await prisma.developerApplication.findMany()
    * ```
    */
  get developerApplication(): Prisma.DeveloperApplicationDelegate<ExtArgs, ClientOptions>;
}

export namespace Prisma {
  export import DMMF = runtime.DMMF

  export type PrismaPromise<T> = $Public.PrismaPromise<T>

  /**
   * Validator
   */
  export import validator = runtime.Public.validator

  /**
   * Prisma Errors
   */
  export import PrismaClientKnownRequestError = runtime.PrismaClientKnownRequestError
  export import PrismaClientUnknownRequestError = runtime.PrismaClientUnknownRequestError
  export import PrismaClientRustPanicError = runtime.PrismaClientRustPanicError
  export import PrismaClientInitializationError = runtime.PrismaClientInitializationError
  export import PrismaClientValidationError = runtime.PrismaClientValidationError

  /**
   * Re-export of sql-template-tag
   */
  export import sql = runtime.sqltag
  export import empty = runtime.empty
  export import join = runtime.join
  export import raw = runtime.raw
  export import Sql = runtime.Sql



  /**
   * Decimal.js
   */
  export import Decimal = runtime.Decimal

  export type DecimalJsLike = runtime.DecimalJsLike

  /**
  * Extensions
  */
  export import Extension = $Extensions.UserArgs
  export import getExtensionContext = runtime.Extensions.getExtensionContext
  export import Args = $Public.Args
  export import Payload = $Public.Payload
  export import Result = $Public.Result
  export import Exact = $Public.Exact

  /**
   * Prisma Client JS version: 7.8.0
   * Query Engine version: 3c6e192761c0362d496ed980de936e2f3cebcd3a
   */
  export type PrismaVersion = {
    client: string
    engine: string
  }

  export const prismaVersion: PrismaVersion

  /**
   * Utility Types
   */


  export import Bytes = runtime.Bytes
  export import JsonObject = runtime.JsonObject
  export import JsonArray = runtime.JsonArray
  export import JsonValue = runtime.JsonValue
  export import InputJsonObject = runtime.InputJsonObject
  export import InputJsonArray = runtime.InputJsonArray
  export import InputJsonValue = runtime.InputJsonValue

  /**
   * Types of the values used to represent different kinds of `null` values when working with JSON fields.
   *
   * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
   */
  namespace NullTypes {
    /**
    * Type of `Prisma.DbNull`.
    *
    * You cannot use other instances of this class. Please use the `Prisma.DbNull` value.
    *
    * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
    */
    class DbNull {
      private DbNull: never
      private constructor()
    }

    /**
    * Type of `Prisma.JsonNull`.
    *
    * You cannot use other instances of this class. Please use the `Prisma.JsonNull` value.
    *
    * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
    */
    class JsonNull {
      private JsonNull: never
      private constructor()
    }

    /**
    * Type of `Prisma.AnyNull`.
    *
    * You cannot use other instances of this class. Please use the `Prisma.AnyNull` value.
    *
    * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
    */
    class AnyNull {
      private AnyNull: never
      private constructor()
    }
  }

  /**
   * Helper for filtering JSON entries that have `null` on the database (empty on the db)
   *
   * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
   */
  export const DbNull: NullTypes.DbNull

  /**
   * Helper for filtering JSON entries that have JSON `null` values (not empty on the db)
   *
   * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
   */
  export const JsonNull: NullTypes.JsonNull

  /**
   * Helper for filtering JSON entries that are `Prisma.DbNull` or `Prisma.JsonNull`
   *
   * @see https://www.prisma.io/docs/concepts/components/prisma-client/working-with-fields/working-with-json-fields#filtering-on-a-json-field
   */
  export const AnyNull: NullTypes.AnyNull

  type SelectAndInclude = {
    select: any
    include: any
  }

  type SelectAndOmit = {
    select: any
    omit: any
  }

  /**
   * Get the type of the value, that the Promise holds.
   */
  export type PromiseType<T extends PromiseLike<any>> = T extends PromiseLike<infer U> ? U : T;

  /**
   * Get the return type of a function which returns a Promise.
   */
  export type PromiseReturnType<T extends (...args: any) => $Utils.JsPromise<any>> = PromiseType<ReturnType<T>>

  /**
   * From T, pick a set of properties whose keys are in the union K
   */
  type Prisma__Pick<T, K extends keyof T> = {
      [P in K]: T[P];
  };


  export type Enumerable<T> = T | Array<T>;

  export type RequiredKeys<T> = {
    [K in keyof T]-?: {} extends Prisma__Pick<T, K> ? never : K
  }[keyof T]

  export type TruthyKeys<T> = keyof {
    [K in keyof T as T[K] extends false | undefined | null ? never : K]: K
  }

  export type TrueKeys<T> = TruthyKeys<Prisma__Pick<T, RequiredKeys<T>>>

  /**
   * Subset
   * @desc From `T` pick properties that exist in `U`. Simple version of Intersection
   */
  export type Subset<T, U> = {
    [key in keyof T]: key extends keyof U ? T[key] : never;
  };

  /**
   * SelectSubset
   * @desc From `T` pick properties that exist in `U`. Simple version of Intersection.
   * Additionally, it validates, if both select and include are present. If the case, it errors.
   */
  export type SelectSubset<T, U> = {
    [key in keyof T]: key extends keyof U ? T[key] : never
  } &
    (T extends SelectAndInclude
      ? 'Please either choose `select` or `include`.'
      : T extends SelectAndOmit
        ? 'Please either choose `select` or `omit`.'
        : {})

  /**
   * Subset + Intersection
   * @desc From `T` pick properties that exist in `U` and intersect `K`
   */
  export type SubsetIntersection<T, U, K> = {
    [key in keyof T]: key extends keyof U ? T[key] : never
  } &
    K

  type Without<T, U> = { [P in Exclude<keyof T, keyof U>]?: never };

  /**
   * XOR is needed to have a real mutually exclusive union type
   * https://stackoverflow.com/questions/42123407/does-typescript-support-mutually-exclusive-types
   */
  type XOR<T, U> =
    T extends object ?
    U extends object ?
      (Without<T, U> & U) | (Without<U, T> & T)
    : U : T


  /**
   * Is T a Record?
   */
  type IsObject<T extends any> = T extends Array<any>
  ? False
  : T extends Date
  ? False
  : T extends Uint8Array
  ? False
  : T extends BigInt
  ? False
  : T extends object
  ? True
  : False


  /**
   * If it's T[], return T
   */
  export type UnEnumerate<T extends unknown> = T extends Array<infer U> ? U : T

  /**
   * From ts-toolbelt
   */

  type __Either<O extends object, K extends Key> = Omit<O, K> &
    {
      // Merge all but K
      [P in K]: Prisma__Pick<O, P & keyof O> // With K possibilities
    }[K]

  type EitherStrict<O extends object, K extends Key> = Strict<__Either<O, K>>

  type EitherLoose<O extends object, K extends Key> = ComputeRaw<__Either<O, K>>

  type _Either<
    O extends object,
    K extends Key,
    strict extends Boolean
  > = {
    1: EitherStrict<O, K>
    0: EitherLoose<O, K>
  }[strict]

  type Either<
    O extends object,
    K extends Key,
    strict extends Boolean = 1
  > = O extends unknown ? _Either<O, K, strict> : never

  export type Union = any

  type PatchUndefined<O extends object, O1 extends object> = {
    [K in keyof O]: O[K] extends undefined ? At<O1, K> : O[K]
  } & {}

  /** Helper Types for "Merge" **/
  export type IntersectOf<U extends Union> = (
    U extends unknown ? (k: U) => void : never
  ) extends (k: infer I) => void
    ? I
    : never

  export type Overwrite<O extends object, O1 extends object> = {
      [K in keyof O]: K extends keyof O1 ? O1[K] : O[K];
  } & {};

  type _Merge<U extends object> = IntersectOf<Overwrite<U, {
      [K in keyof U]-?: At<U, K>;
  }>>;

  type Key = string | number | symbol;
  type AtBasic<O extends object, K extends Key> = K extends keyof O ? O[K] : never;
  type AtStrict<O extends object, K extends Key> = O[K & keyof O];
  type AtLoose<O extends object, K extends Key> = O extends unknown ? AtStrict<O, K> : never;
  export type At<O extends object, K extends Key, strict extends Boolean = 1> = {
      1: AtStrict<O, K>;
      0: AtLoose<O, K>;
  }[strict];

  export type ComputeRaw<A extends any> = A extends Function ? A : {
    [K in keyof A]: A[K];
  } & {};

  export type OptionalFlat<O> = {
    [K in keyof O]?: O[K];
  } & {};

  type _Record<K extends keyof any, T> = {
    [P in K]: T;
  };

  // cause typescript not to expand types and preserve names
  type NoExpand<T> = T extends unknown ? T : never;

  // this type assumes the passed object is entirely optional
  type AtLeast<O extends object, K extends string> = NoExpand<
    O extends unknown
    ? | (K extends keyof O ? { [P in K]: O[P] } & O : O)
      | {[P in keyof O as P extends K ? P : never]-?: O[P]} & O
    : never>;

  type _Strict<U, _U = U> = U extends unknown ? U & OptionalFlat<_Record<Exclude<Keys<_U>, keyof U>, never>> : never;

  export type Strict<U extends object> = ComputeRaw<_Strict<U>>;
  /** End Helper Types for "Merge" **/

  export type Merge<U extends object> = ComputeRaw<_Merge<Strict<U>>>;

  /**
  A [[Boolean]]
  */
  export type Boolean = True | False

  // /**
  // 1
  // */
  export type True = 1

  /**
  0
  */
  export type False = 0

  export type Not<B extends Boolean> = {
    0: 1
    1: 0
  }[B]

  export type Extends<A1 extends any, A2 extends any> = [A1] extends [never]
    ? 0 // anything `never` is false
    : A1 extends A2
    ? 1
    : 0

  export type Has<U extends Union, U1 extends Union> = Not<
    Extends<Exclude<U1, U>, U1>
  >

  export type Or<B1 extends Boolean, B2 extends Boolean> = {
    0: {
      0: 0
      1: 1
    }
    1: {
      0: 1
      1: 1
    }
  }[B1][B2]

  export type Keys<U extends Union> = U extends unknown ? keyof U : never

  type Cast<A, B> = A extends B ? A : B;

  export const type: unique symbol;



  /**
   * Used by group by
   */

  export type GetScalarType<T, O> = O extends object ? {
    [P in keyof T]: P extends keyof O
      ? O[P]
      : never
  } : never

  type FieldPaths<
    T,
    U = Omit<T, '_avg' | '_sum' | '_count' | '_min' | '_max'>
  > = IsObject<T> extends True ? U : T

  type GetHavingFields<T> = {
    [K in keyof T]: Or<
      Or<Extends<'OR', K>, Extends<'AND', K>>,
      Extends<'NOT', K>
    > extends True
      ? // infer is only needed to not hit TS limit
        // based on the brilliant idea of Pierre-Antoine Mills
        // https://github.com/microsoft/TypeScript/issues/30188#issuecomment-478938437
        T[K] extends infer TK
        ? GetHavingFields<UnEnumerate<TK> extends object ? Merge<UnEnumerate<TK>> : never>
        : never
      : {} extends FieldPaths<T[K]>
      ? never
      : K
  }[keyof T]

  /**
   * Convert tuple to union
   */
  type _TupleToUnion<T> = T extends (infer E)[] ? E : never
  type TupleToUnion<K extends readonly any[]> = _TupleToUnion<K>
  type MaybeTupleToUnion<T> = T extends any[] ? TupleToUnion<T> : T

  /**
   * Like `Pick`, but additionally can also accept an array of keys
   */
  type PickEnumerable<T, K extends Enumerable<keyof T> | keyof T> = Prisma__Pick<T, MaybeTupleToUnion<K>>

  /**
   * Exclude all keys with underscores
   */
  type ExcludeUnderscoreKeys<T extends string> = T extends `_${string}` ? never : T


  export type FieldRef<Model, FieldType> = runtime.FieldRef<Model, FieldType>

  type FieldRefInputType<Model, FieldType> = Model extends never ? never : FieldRef<Model, FieldType>


  export const ModelName: {
    DeveloperApplication: 'DeveloperApplication'
  };

  export type ModelName = (typeof ModelName)[keyof typeof ModelName]



  interface TypeMapCb<ClientOptions = {}> extends $Utils.Fn<{extArgs: $Extensions.InternalArgs }, $Utils.Record<string, any>> {
    returns: Prisma.TypeMap<this['params']['extArgs'], ClientOptions extends { omit: infer OmitOptions } ? OmitOptions : {}>
  }

  export type TypeMap<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> = {
    globalOmitOptions: {
      omit: GlobalOmitOptions
    }
    meta: {
      modelProps: "developerApplication"
      txIsolationLevel: Prisma.TransactionIsolationLevel
    }
    model: {
      DeveloperApplication: {
        payload: Prisma.$DeveloperApplicationPayload<ExtArgs>
        fields: Prisma.DeveloperApplicationFieldRefs
        operations: {
          findUnique: {
            args: Prisma.DeveloperApplicationFindUniqueArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload> | null
          }
          findUniqueOrThrow: {
            args: Prisma.DeveloperApplicationFindUniqueOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>
          }
          findFirst: {
            args: Prisma.DeveloperApplicationFindFirstArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload> | null
          }
          findFirstOrThrow: {
            args: Prisma.DeveloperApplicationFindFirstOrThrowArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>
          }
          findMany: {
            args: Prisma.DeveloperApplicationFindManyArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>[]
          }
          create: {
            args: Prisma.DeveloperApplicationCreateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>
          }
          createMany: {
            args: Prisma.DeveloperApplicationCreateManyArgs<ExtArgs>
            result: BatchPayload
          }
          createManyAndReturn: {
            args: Prisma.DeveloperApplicationCreateManyAndReturnArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>[]
          }
          delete: {
            args: Prisma.DeveloperApplicationDeleteArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>
          }
          update: {
            args: Prisma.DeveloperApplicationUpdateArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>
          }
          deleteMany: {
            args: Prisma.DeveloperApplicationDeleteManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateMany: {
            args: Prisma.DeveloperApplicationUpdateManyArgs<ExtArgs>
            result: BatchPayload
          }
          updateManyAndReturn: {
            args: Prisma.DeveloperApplicationUpdateManyAndReturnArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>[]
          }
          upsert: {
            args: Prisma.DeveloperApplicationUpsertArgs<ExtArgs>
            result: $Utils.PayloadToResult<Prisma.$DeveloperApplicationPayload>
          }
          aggregate: {
            args: Prisma.DeveloperApplicationAggregateArgs<ExtArgs>
            result: $Utils.Optional<AggregateDeveloperApplication>
          }
          groupBy: {
            args: Prisma.DeveloperApplicationGroupByArgs<ExtArgs>
            result: $Utils.Optional<DeveloperApplicationGroupByOutputType>[]
          }
          count: {
            args: Prisma.DeveloperApplicationCountArgs<ExtArgs>
            result: $Utils.Optional<DeveloperApplicationCountAggregateOutputType> | number
          }
        }
      }
    }
  } & {
    other: {
      payload: any
      operations: {
        $executeRaw: {
          args: [query: TemplateStringsArray | Prisma.Sql, ...values: any[]],
          result: any
        }
        $executeRawUnsafe: {
          args: [query: string, ...values: any[]],
          result: any
        }
        $queryRaw: {
          args: [query: TemplateStringsArray | Prisma.Sql, ...values: any[]],
          result: any
        }
        $queryRawUnsafe: {
          args: [query: string, ...values: any[]],
          result: any
        }
      }
    }
  }
  export const defineExtension: $Extensions.ExtendsHook<"define", Prisma.TypeMapCb, $Extensions.DefaultArgs>
  export type DefaultPrismaClient = PrismaClient
  export type ErrorFormat = 'pretty' | 'colorless' | 'minimal'
  export interface PrismaClientOptions {
    /**
     * @default "colorless"
     */
    errorFormat?: ErrorFormat
    /**
     * @example
     * ```
     * // Shorthand for `emit: 'stdout'`
     * log: ['query', 'info', 'warn', 'error']
     * 
     * // Emit as events only
     * log: [
     *   { emit: 'event', level: 'query' },
     *   { emit: 'event', level: 'info' },
     *   { emit: 'event', level: 'warn' }
     *   { emit: 'event', level: 'error' }
     * ]
     * 
     * / Emit as events and log to stdout
     * og: [
     *  { emit: 'stdout', level: 'query' },
     *  { emit: 'stdout', level: 'info' },
     *  { emit: 'stdout', level: 'warn' }
     *  { emit: 'stdout', level: 'error' }
     * 
     * ```
     * Read more in our [docs](https://pris.ly/d/logging).
     */
    log?: (LogLevel | LogDefinition)[]
    /**
     * The default values for transactionOptions
     * maxWait ?= 2000
     * timeout ?= 5000
     */
    transactionOptions?: {
      maxWait?: number
      timeout?: number
      isolationLevel?: Prisma.TransactionIsolationLevel
    }
    /**
     * Instance of a Driver Adapter, e.g., like one provided by `@prisma/adapter-planetscale`
     */
    adapter?: runtime.SqlDriverAdapterFactory
    /**
     * Prisma Accelerate URL allowing the client to connect through Accelerate instead of a direct database.
     */
    accelerateUrl?: string
    /**
     * Global configuration for omitting model fields by default.
     * 
     * @example
     * ```
     * const prisma = new PrismaClient({
     *   omit: {
     *     user: {
     *       password: true
     *     }
     *   }
     * })
     * ```
     */
    omit?: Prisma.GlobalOmitConfig
    /**
     * SQL commenter plugins that add metadata to SQL queries as comments.
     * Comments follow the sqlcommenter format: https://google.github.io/sqlcommenter/
     * 
     * @example
     * ```
     * const prisma = new PrismaClient({
     *   adapter,
     *   comments: [
     *     traceContext(),
     *     queryInsights(),
     *   ],
     * })
     * ```
     */
    comments?: runtime.SqlCommenterPlugin[]
  }
  export type GlobalOmitConfig = {
    developerApplication?: DeveloperApplicationOmit
  }

  /* Types for Logging */
  export type LogLevel = 'info' | 'query' | 'warn' | 'error'
  export type LogDefinition = {
    level: LogLevel
    emit: 'stdout' | 'event'
  }

  export type CheckIsLogLevel<T> = T extends LogLevel ? T : never;

  export type GetLogType<T> = CheckIsLogLevel<
    T extends LogDefinition ? T['level'] : T
  >;

  export type GetEvents<T extends any[]> = T extends Array<LogLevel | LogDefinition>
    ? GetLogType<T[number]>
    : never;

  export type QueryEvent = {
    timestamp: Date
    query: string
    params: string
    duration: number
    target: string
  }

  export type LogEvent = {
    timestamp: Date
    message: string
    target: string
  }
  /* End Types for Logging */


  export type PrismaAction =
    | 'findUnique'
    | 'findUniqueOrThrow'
    | 'findMany'
    | 'findFirst'
    | 'findFirstOrThrow'
    | 'create'
    | 'createMany'
    | 'createManyAndReturn'
    | 'update'
    | 'updateMany'
    | 'updateManyAndReturn'
    | 'upsert'
    | 'delete'
    | 'deleteMany'
    | 'executeRaw'
    | 'queryRaw'
    | 'aggregate'
    | 'count'
    | 'runCommandRaw'
    | 'findRaw'
    | 'groupBy'

  // tested in getLogLevel.test.ts
  export function getLogLevel(log: Array<LogLevel | LogDefinition>): LogLevel | undefined;

  /**
   * `PrismaClient` proxy available in interactive transactions.
   */
  export type TransactionClient = Omit<Prisma.DefaultPrismaClient, runtime.ITXClientDenyList>

  export type Datasource = {
    url?: string
  }

  /**
   * Count Types
   */



  /**
   * Models
   */

  /**
   * Model DeveloperApplication
   */

  export type AggregateDeveloperApplication = {
    _count: DeveloperApplicationCountAggregateOutputType | null
    _avg: DeveloperApplicationAvgAggregateOutputType | null
    _sum: DeveloperApplicationSumAggregateOutputType | null
    _min: DeveloperApplicationMinAggregateOutputType | null
    _max: DeveloperApplicationMaxAggregateOutputType | null
  }

  export type DeveloperApplicationAvgAggregateOutputType = {
    yearsExperience: number | null
  }

  export type DeveloperApplicationSumAggregateOutputType = {
    yearsExperience: number | null
  }

  export type DeveloperApplicationMinAggregateOutputType = {
    id: string | null
    caseRef: string | null
    state: string | null
    applicantName: string | null
    applicantEmail: string | null
    githubUsername: string | null
    location: string | null
    yearsExperience: number | null
    primaryLanguage: string | null
    motivation: string | null
    reviewerNotes: string | null
    reviewerDecision: string | null
    submittedById: string | null
    createdAt: Date | null
    updatedAt: Date | null
  }

  export type DeveloperApplicationMaxAggregateOutputType = {
    id: string | null
    caseRef: string | null
    state: string | null
    applicantName: string | null
    applicantEmail: string | null
    githubUsername: string | null
    location: string | null
    yearsExperience: number | null
    primaryLanguage: string | null
    motivation: string | null
    reviewerNotes: string | null
    reviewerDecision: string | null
    submittedById: string | null
    createdAt: Date | null
    updatedAt: Date | null
  }

  export type DeveloperApplicationCountAggregateOutputType = {
    id: number
    caseRef: number
    state: number
    applicantName: number
    applicantEmail: number
    githubUsername: number
    location: number
    yearsExperience: number
    primaryLanguage: number
    frameworks: number
    motivation: number
    reviewerNotes: number
    reviewerDecision: number
    submittedById: number
    createdAt: number
    updatedAt: number
    _all: number
  }


  export type DeveloperApplicationAvgAggregateInputType = {
    yearsExperience?: true
  }

  export type DeveloperApplicationSumAggregateInputType = {
    yearsExperience?: true
  }

  export type DeveloperApplicationMinAggregateInputType = {
    id?: true
    caseRef?: true
    state?: true
    applicantName?: true
    applicantEmail?: true
    githubUsername?: true
    location?: true
    yearsExperience?: true
    primaryLanguage?: true
    motivation?: true
    reviewerNotes?: true
    reviewerDecision?: true
    submittedById?: true
    createdAt?: true
    updatedAt?: true
  }

  export type DeveloperApplicationMaxAggregateInputType = {
    id?: true
    caseRef?: true
    state?: true
    applicantName?: true
    applicantEmail?: true
    githubUsername?: true
    location?: true
    yearsExperience?: true
    primaryLanguage?: true
    motivation?: true
    reviewerNotes?: true
    reviewerDecision?: true
    submittedById?: true
    createdAt?: true
    updatedAt?: true
  }

  export type DeveloperApplicationCountAggregateInputType = {
    id?: true
    caseRef?: true
    state?: true
    applicantName?: true
    applicantEmail?: true
    githubUsername?: true
    location?: true
    yearsExperience?: true
    primaryLanguage?: true
    frameworks?: true
    motivation?: true
    reviewerNotes?: true
    reviewerDecision?: true
    submittedById?: true
    createdAt?: true
    updatedAt?: true
    _all?: true
  }

  export type DeveloperApplicationAggregateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which DeveloperApplication to aggregate.
     */
    where?: DeveloperApplicationWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of DeveloperApplications to fetch.
     */
    orderBy?: DeveloperApplicationOrderByWithRelationInput | DeveloperApplicationOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the start position
     */
    cursor?: DeveloperApplicationWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` DeveloperApplications from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` DeveloperApplications.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Count returned DeveloperApplications
    **/
    _count?: true | DeveloperApplicationCountAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to average
    **/
    _avg?: DeveloperApplicationAvgAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to sum
    **/
    _sum?: DeveloperApplicationSumAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the minimum value
    **/
    _min?: DeveloperApplicationMinAggregateInputType
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/aggregations Aggregation Docs}
     * 
     * Select which fields to find the maximum value
    **/
    _max?: DeveloperApplicationMaxAggregateInputType
  }

  export type GetDeveloperApplicationAggregateType<T extends DeveloperApplicationAggregateArgs> = {
        [P in keyof T & keyof AggregateDeveloperApplication]: P extends '_count' | 'count'
      ? T[P] extends true
        ? number
        : GetScalarType<T[P], AggregateDeveloperApplication[P]>
      : GetScalarType<T[P], AggregateDeveloperApplication[P]>
  }




  export type DeveloperApplicationGroupByArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    where?: DeveloperApplicationWhereInput
    orderBy?: DeveloperApplicationOrderByWithAggregationInput | DeveloperApplicationOrderByWithAggregationInput[]
    by: DeveloperApplicationScalarFieldEnum[] | DeveloperApplicationScalarFieldEnum
    having?: DeveloperApplicationScalarWhereWithAggregatesInput
    take?: number
    skip?: number
    _count?: DeveloperApplicationCountAggregateInputType | true
    _avg?: DeveloperApplicationAvgAggregateInputType
    _sum?: DeveloperApplicationSumAggregateInputType
    _min?: DeveloperApplicationMinAggregateInputType
    _max?: DeveloperApplicationMaxAggregateInputType
  }

  export type DeveloperApplicationGroupByOutputType = {
    id: string
    caseRef: string | null
    state: string
    applicantName: string | null
    applicantEmail: string | null
    githubUsername: string | null
    location: string | null
    yearsExperience: number | null
    primaryLanguage: string | null
    frameworks: string[]
    motivation: string | null
    reviewerNotes: string | null
    reviewerDecision: string | null
    submittedById: string | null
    createdAt: Date
    updatedAt: Date
    _count: DeveloperApplicationCountAggregateOutputType | null
    _avg: DeveloperApplicationAvgAggregateOutputType | null
    _sum: DeveloperApplicationSumAggregateOutputType | null
    _min: DeveloperApplicationMinAggregateOutputType | null
    _max: DeveloperApplicationMaxAggregateOutputType | null
  }

  type GetDeveloperApplicationGroupByPayload<T extends DeveloperApplicationGroupByArgs> = Prisma.PrismaPromise<
    Array<
      PickEnumerable<DeveloperApplicationGroupByOutputType, T['by']> &
        {
          [P in ((keyof T) & (keyof DeveloperApplicationGroupByOutputType))]: P extends '_count'
            ? T[P] extends boolean
              ? number
              : GetScalarType<T[P], DeveloperApplicationGroupByOutputType[P]>
            : GetScalarType<T[P], DeveloperApplicationGroupByOutputType[P]>
        }
      >
    >


  export type DeveloperApplicationSelect<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    id?: boolean
    caseRef?: boolean
    state?: boolean
    applicantName?: boolean
    applicantEmail?: boolean
    githubUsername?: boolean
    location?: boolean
    yearsExperience?: boolean
    primaryLanguage?: boolean
    frameworks?: boolean
    motivation?: boolean
    reviewerNotes?: boolean
    reviewerDecision?: boolean
    submittedById?: boolean
    createdAt?: boolean
    updatedAt?: boolean
  }, ExtArgs["result"]["developerApplication"]>

  export type DeveloperApplicationSelectCreateManyAndReturn<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    id?: boolean
    caseRef?: boolean
    state?: boolean
    applicantName?: boolean
    applicantEmail?: boolean
    githubUsername?: boolean
    location?: boolean
    yearsExperience?: boolean
    primaryLanguage?: boolean
    frameworks?: boolean
    motivation?: boolean
    reviewerNotes?: boolean
    reviewerDecision?: boolean
    submittedById?: boolean
    createdAt?: boolean
    updatedAt?: boolean
  }, ExtArgs["result"]["developerApplication"]>

  export type DeveloperApplicationSelectUpdateManyAndReturn<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetSelect<{
    id?: boolean
    caseRef?: boolean
    state?: boolean
    applicantName?: boolean
    applicantEmail?: boolean
    githubUsername?: boolean
    location?: boolean
    yearsExperience?: boolean
    primaryLanguage?: boolean
    frameworks?: boolean
    motivation?: boolean
    reviewerNotes?: boolean
    reviewerDecision?: boolean
    submittedById?: boolean
    createdAt?: boolean
    updatedAt?: boolean
  }, ExtArgs["result"]["developerApplication"]>

  export type DeveloperApplicationSelectScalar = {
    id?: boolean
    caseRef?: boolean
    state?: boolean
    applicantName?: boolean
    applicantEmail?: boolean
    githubUsername?: boolean
    location?: boolean
    yearsExperience?: boolean
    primaryLanguage?: boolean
    frameworks?: boolean
    motivation?: boolean
    reviewerNotes?: boolean
    reviewerDecision?: boolean
    submittedById?: boolean
    createdAt?: boolean
    updatedAt?: boolean
  }

  export type DeveloperApplicationOmit<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = $Extensions.GetOmit<"id" | "caseRef" | "state" | "applicantName" | "applicantEmail" | "githubUsername" | "location" | "yearsExperience" | "primaryLanguage" | "frameworks" | "motivation" | "reviewerNotes" | "reviewerDecision" | "submittedById" | "createdAt" | "updatedAt", ExtArgs["result"]["developerApplication"]>

  export type $DeveloperApplicationPayload<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    name: "DeveloperApplication"
    objects: {}
    scalars: $Extensions.GetPayloadResult<{
      id: string
      caseRef: string | null
      state: string
      applicantName: string | null
      applicantEmail: string | null
      githubUsername: string | null
      location: string | null
      yearsExperience: number | null
      primaryLanguage: string | null
      frameworks: string[]
      motivation: string | null
      reviewerNotes: string | null
      reviewerDecision: string | null
      submittedById: string | null
      createdAt: Date
      updatedAt: Date
    }, ExtArgs["result"]["developerApplication"]>
    composites: {}
  }

  type DeveloperApplicationGetPayload<S extends boolean | null | undefined | DeveloperApplicationDefaultArgs> = $Result.GetResult<Prisma.$DeveloperApplicationPayload, S>

  type DeveloperApplicationCountArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> =
    Omit<DeveloperApplicationFindManyArgs, 'select' | 'include' | 'distinct' | 'omit'> & {
      select?: DeveloperApplicationCountAggregateInputType | true
    }

  export interface DeveloperApplicationDelegate<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> {
    [K: symbol]: { types: Prisma.TypeMap<ExtArgs>['model']['DeveloperApplication'], meta: { name: 'DeveloperApplication' } }
    /**
     * Find zero or one DeveloperApplication that matches the filter.
     * @param {DeveloperApplicationFindUniqueArgs} args - Arguments to find a DeveloperApplication
     * @example
     * // Get one DeveloperApplication
     * const developerApplication = await prisma.developerApplication.findUnique({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUnique<T extends DeveloperApplicationFindUniqueArgs>(args: SelectSubset<T, DeveloperApplicationFindUniqueArgs<ExtArgs>>): Prisma__DeveloperApplicationClient<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "findUnique", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find one DeveloperApplication that matches the filter or throw an error with `error.code='P2025'`
     * if no matches were found.
     * @param {DeveloperApplicationFindUniqueOrThrowArgs} args - Arguments to find a DeveloperApplication
     * @example
     * // Get one DeveloperApplication
     * const developerApplication = await prisma.developerApplication.findUniqueOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findUniqueOrThrow<T extends DeveloperApplicationFindUniqueOrThrowArgs>(args: SelectSubset<T, DeveloperApplicationFindUniqueOrThrowArgs<ExtArgs>>): Prisma__DeveloperApplicationClient<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "findUniqueOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first DeveloperApplication that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {DeveloperApplicationFindFirstArgs} args - Arguments to find a DeveloperApplication
     * @example
     * // Get one DeveloperApplication
     * const developerApplication = await prisma.developerApplication.findFirst({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirst<T extends DeveloperApplicationFindFirstArgs>(args?: SelectSubset<T, DeveloperApplicationFindFirstArgs<ExtArgs>>): Prisma__DeveloperApplicationClient<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "findFirst", GlobalOmitOptions> | null, null, ExtArgs, GlobalOmitOptions>

    /**
     * Find the first DeveloperApplication that matches the filter or
     * throw `PrismaKnownClientError` with `P2025` code if no matches were found.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {DeveloperApplicationFindFirstOrThrowArgs} args - Arguments to find a DeveloperApplication
     * @example
     * // Get one DeveloperApplication
     * const developerApplication = await prisma.developerApplication.findFirstOrThrow({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     */
    findFirstOrThrow<T extends DeveloperApplicationFindFirstOrThrowArgs>(args?: SelectSubset<T, DeveloperApplicationFindFirstOrThrowArgs<ExtArgs>>): Prisma__DeveloperApplicationClient<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "findFirstOrThrow", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Find zero or more DeveloperApplications that matches the filter.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {DeveloperApplicationFindManyArgs} args - Arguments to filter and select certain fields only.
     * @example
     * // Get all DeveloperApplications
     * const developerApplications = await prisma.developerApplication.findMany()
     * 
     * // Get first 10 DeveloperApplications
     * const developerApplications = await prisma.developerApplication.findMany({ take: 10 })
     * 
     * // Only select the `id`
     * const developerApplicationWithIdOnly = await prisma.developerApplication.findMany({ select: { id: true } })
     * 
     */
    findMany<T extends DeveloperApplicationFindManyArgs>(args?: SelectSubset<T, DeveloperApplicationFindManyArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "findMany", GlobalOmitOptions>>

    /**
     * Create a DeveloperApplication.
     * @param {DeveloperApplicationCreateArgs} args - Arguments to create a DeveloperApplication.
     * @example
     * // Create one DeveloperApplication
     * const DeveloperApplication = await prisma.developerApplication.create({
     *   data: {
     *     // ... data to create a DeveloperApplication
     *   }
     * })
     * 
     */
    create<T extends DeveloperApplicationCreateArgs>(args: SelectSubset<T, DeveloperApplicationCreateArgs<ExtArgs>>): Prisma__DeveloperApplicationClient<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "create", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Create many DeveloperApplications.
     * @param {DeveloperApplicationCreateManyArgs} args - Arguments to create many DeveloperApplications.
     * @example
     * // Create many DeveloperApplications
     * const developerApplication = await prisma.developerApplication.createMany({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     *     
     */
    createMany<T extends DeveloperApplicationCreateManyArgs>(args?: SelectSubset<T, DeveloperApplicationCreateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Create many DeveloperApplications and returns the data saved in the database.
     * @param {DeveloperApplicationCreateManyAndReturnArgs} args - Arguments to create many DeveloperApplications.
     * @example
     * // Create many DeveloperApplications
     * const developerApplication = await prisma.developerApplication.createManyAndReturn({
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     * 
     * // Create many DeveloperApplications and only return the `id`
     * const developerApplicationWithIdOnly = await prisma.developerApplication.createManyAndReturn({
     *   select: { id: true },
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * 
     */
    createManyAndReturn<T extends DeveloperApplicationCreateManyAndReturnArgs>(args?: SelectSubset<T, DeveloperApplicationCreateManyAndReturnArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "createManyAndReturn", GlobalOmitOptions>>

    /**
     * Delete a DeveloperApplication.
     * @param {DeveloperApplicationDeleteArgs} args - Arguments to delete one DeveloperApplication.
     * @example
     * // Delete one DeveloperApplication
     * const DeveloperApplication = await prisma.developerApplication.delete({
     *   where: {
     *     // ... filter to delete one DeveloperApplication
     *   }
     * })
     * 
     */
    delete<T extends DeveloperApplicationDeleteArgs>(args: SelectSubset<T, DeveloperApplicationDeleteArgs<ExtArgs>>): Prisma__DeveloperApplicationClient<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "delete", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Update one DeveloperApplication.
     * @param {DeveloperApplicationUpdateArgs} args - Arguments to update one DeveloperApplication.
     * @example
     * // Update one DeveloperApplication
     * const developerApplication = await prisma.developerApplication.update({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    update<T extends DeveloperApplicationUpdateArgs>(args: SelectSubset<T, DeveloperApplicationUpdateArgs<ExtArgs>>): Prisma__DeveloperApplicationClient<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "update", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>

    /**
     * Delete zero or more DeveloperApplications.
     * @param {DeveloperApplicationDeleteManyArgs} args - Arguments to filter DeveloperApplications to delete.
     * @example
     * // Delete a few DeveloperApplications
     * const { count } = await prisma.developerApplication.deleteMany({
     *   where: {
     *     // ... provide filter here
     *   }
     * })
     * 
     */
    deleteMany<T extends DeveloperApplicationDeleteManyArgs>(args?: SelectSubset<T, DeveloperApplicationDeleteManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more DeveloperApplications.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {DeveloperApplicationUpdateManyArgs} args - Arguments to update one or more rows.
     * @example
     * // Update many DeveloperApplications
     * const developerApplication = await prisma.developerApplication.updateMany({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: {
     *     // ... provide data here
     *   }
     * })
     * 
     */
    updateMany<T extends DeveloperApplicationUpdateManyArgs>(args: SelectSubset<T, DeveloperApplicationUpdateManyArgs<ExtArgs>>): Prisma.PrismaPromise<BatchPayload>

    /**
     * Update zero or more DeveloperApplications and returns the data updated in the database.
     * @param {DeveloperApplicationUpdateManyAndReturnArgs} args - Arguments to update many DeveloperApplications.
     * @example
     * // Update many DeveloperApplications
     * const developerApplication = await prisma.developerApplication.updateManyAndReturn({
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     * 
     * // Update zero or more DeveloperApplications and only return the `id`
     * const developerApplicationWithIdOnly = await prisma.developerApplication.updateManyAndReturn({
     *   select: { id: true },
     *   where: {
     *     // ... provide filter here
     *   },
     *   data: [
     *     // ... provide data here
     *   ]
     * })
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * 
     */
    updateManyAndReturn<T extends DeveloperApplicationUpdateManyAndReturnArgs>(args: SelectSubset<T, DeveloperApplicationUpdateManyAndReturnArgs<ExtArgs>>): Prisma.PrismaPromise<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "updateManyAndReturn", GlobalOmitOptions>>

    /**
     * Create or update one DeveloperApplication.
     * @param {DeveloperApplicationUpsertArgs} args - Arguments to update or create a DeveloperApplication.
     * @example
     * // Update or create a DeveloperApplication
     * const developerApplication = await prisma.developerApplication.upsert({
     *   create: {
     *     // ... data to create a DeveloperApplication
     *   },
     *   update: {
     *     // ... in case it already exists, update
     *   },
     *   where: {
     *     // ... the filter for the DeveloperApplication we want to update
     *   }
     * })
     */
    upsert<T extends DeveloperApplicationUpsertArgs>(args: SelectSubset<T, DeveloperApplicationUpsertArgs<ExtArgs>>): Prisma__DeveloperApplicationClient<$Result.GetResult<Prisma.$DeveloperApplicationPayload<ExtArgs>, T, "upsert", GlobalOmitOptions>, never, ExtArgs, GlobalOmitOptions>


    /**
     * Count the number of DeveloperApplications.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {DeveloperApplicationCountArgs} args - Arguments to filter DeveloperApplications to count.
     * @example
     * // Count the number of DeveloperApplications
     * const count = await prisma.developerApplication.count({
     *   where: {
     *     // ... the filter for the DeveloperApplications we want to count
     *   }
     * })
    **/
    count<T extends DeveloperApplicationCountArgs>(
      args?: Subset<T, DeveloperApplicationCountArgs>,
    ): Prisma.PrismaPromise<
      T extends $Utils.Record<'select', any>
        ? T['select'] extends true
          ? number
          : GetScalarType<T['select'], DeveloperApplicationCountAggregateOutputType>
        : number
    >

    /**
     * Allows you to perform aggregations operations on a DeveloperApplication.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {DeveloperApplicationAggregateArgs} args - Select which aggregations you would like to apply and on what fields.
     * @example
     * // Ordered by age ascending
     * // Where email contains prisma.io
     * // Limited to the 10 users
     * const aggregations = await prisma.user.aggregate({
     *   _avg: {
     *     age: true,
     *   },
     *   where: {
     *     email: {
     *       contains: "prisma.io",
     *     },
     *   },
     *   orderBy: {
     *     age: "asc",
     *   },
     *   take: 10,
     * })
    **/
    aggregate<T extends DeveloperApplicationAggregateArgs>(args: Subset<T, DeveloperApplicationAggregateArgs>): Prisma.PrismaPromise<GetDeveloperApplicationAggregateType<T>>

    /**
     * Group by DeveloperApplication.
     * Note, that providing `undefined` is treated as the value not being there.
     * Read more here: https://pris.ly/d/null-undefined
     * @param {DeveloperApplicationGroupByArgs} args - Group by arguments.
     * @example
     * // Group by city, order by createdAt, get count
     * const result = await prisma.user.groupBy({
     *   by: ['city', 'createdAt'],
     *   orderBy: {
     *     createdAt: true
     *   },
     *   _count: {
     *     _all: true
     *   },
     * })
     * 
    **/
    groupBy<
      T extends DeveloperApplicationGroupByArgs,
      HasSelectOrTake extends Or<
        Extends<'skip', Keys<T>>,
        Extends<'take', Keys<T>>
      >,
      OrderByArg extends True extends HasSelectOrTake
        ? { orderBy: DeveloperApplicationGroupByArgs['orderBy'] }
        : { orderBy?: DeveloperApplicationGroupByArgs['orderBy'] },
      OrderFields extends ExcludeUnderscoreKeys<Keys<MaybeTupleToUnion<T['orderBy']>>>,
      ByFields extends MaybeTupleToUnion<T['by']>,
      ByValid extends Has<ByFields, OrderFields>,
      HavingFields extends GetHavingFields<T['having']>,
      HavingValid extends Has<ByFields, HavingFields>,
      ByEmpty extends T['by'] extends never[] ? True : False,
      InputErrors extends ByEmpty extends True
      ? `Error: "by" must not be empty.`
      : HavingValid extends False
      ? {
          [P in HavingFields]: P extends ByFields
            ? never
            : P extends string
            ? `Error: Field "${P}" used in "having" needs to be provided in "by".`
            : [
                Error,
                'Field ',
                P,
                ` in "having" needs to be provided in "by"`,
              ]
        }[HavingFields]
      : 'take' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "take", you also need to provide "orderBy"'
      : 'skip' extends Keys<T>
      ? 'orderBy' extends Keys<T>
        ? ByValid extends True
          ? {}
          : {
              [P in OrderFields]: P extends ByFields
                ? never
                : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
            }[OrderFields]
        : 'Error: If you provide "skip", you also need to provide "orderBy"'
      : ByValid extends True
      ? {}
      : {
          [P in OrderFields]: P extends ByFields
            ? never
            : `Error: Field "${P}" in "orderBy" needs to be provided in "by"`
        }[OrderFields]
    >(args: SubsetIntersection<T, DeveloperApplicationGroupByArgs, OrderByArg> & InputErrors): {} extends InputErrors ? GetDeveloperApplicationGroupByPayload<T> : Prisma.PrismaPromise<InputErrors>
  /**
   * Fields of the DeveloperApplication model
   */
  readonly fields: DeveloperApplicationFieldRefs;
  }

  /**
   * The delegate class that acts as a "Promise-like" for DeveloperApplication.
   * Why is this prefixed with `Prisma__`?
   * Because we want to prevent naming conflicts as mentioned in
   * https://github.com/prisma/prisma-client-js/issues/707
   */
  export interface Prisma__DeveloperApplicationClient<T, Null = never, ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs, GlobalOmitOptions = {}> extends Prisma.PrismaPromise<T> {
    readonly [Symbol.toStringTag]: "PrismaPromise"
    /**
     * Attaches callbacks for the resolution and/or rejection of the Promise.
     * @param onfulfilled The callback to execute when the Promise is resolved.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of which ever callback is executed.
     */
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): $Utils.JsPromise<TResult1 | TResult2>
    /**
     * Attaches a callback for only the rejection of the Promise.
     * @param onrejected The callback to execute when the Promise is rejected.
     * @returns A Promise for the completion of the callback.
     */
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): $Utils.JsPromise<T | TResult>
    /**
     * Attaches a callback that is invoked when the Promise is settled (fulfilled or rejected). The
     * resolved value cannot be modified from the callback.
     * @param onfinally The callback to execute when the Promise is settled (fulfilled or rejected).
     * @returns A Promise for the completion of the callback.
     */
    finally(onfinally?: (() => void) | undefined | null): $Utils.JsPromise<T>
  }




  /**
   * Fields of the DeveloperApplication model
   */
  interface DeveloperApplicationFieldRefs {
    readonly id: FieldRef<"DeveloperApplication", 'String'>
    readonly caseRef: FieldRef<"DeveloperApplication", 'String'>
    readonly state: FieldRef<"DeveloperApplication", 'String'>
    readonly applicantName: FieldRef<"DeveloperApplication", 'String'>
    readonly applicantEmail: FieldRef<"DeveloperApplication", 'String'>
    readonly githubUsername: FieldRef<"DeveloperApplication", 'String'>
    readonly location: FieldRef<"DeveloperApplication", 'String'>
    readonly yearsExperience: FieldRef<"DeveloperApplication", 'Int'>
    readonly primaryLanguage: FieldRef<"DeveloperApplication", 'String'>
    readonly frameworks: FieldRef<"DeveloperApplication", 'String[]'>
    readonly motivation: FieldRef<"DeveloperApplication", 'String'>
    readonly reviewerNotes: FieldRef<"DeveloperApplication", 'String'>
    readonly reviewerDecision: FieldRef<"DeveloperApplication", 'String'>
    readonly submittedById: FieldRef<"DeveloperApplication", 'String'>
    readonly createdAt: FieldRef<"DeveloperApplication", 'DateTime'>
    readonly updatedAt: FieldRef<"DeveloperApplication", 'DateTime'>
  }
    

  // Custom InputTypes
  /**
   * DeveloperApplication findUnique
   */
  export type DeveloperApplicationFindUniqueArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * Filter, which DeveloperApplication to fetch.
     */
    where: DeveloperApplicationWhereUniqueInput
  }

  /**
   * DeveloperApplication findUniqueOrThrow
   */
  export type DeveloperApplicationFindUniqueOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * Filter, which DeveloperApplication to fetch.
     */
    where: DeveloperApplicationWhereUniqueInput
  }

  /**
   * DeveloperApplication findFirst
   */
  export type DeveloperApplicationFindFirstArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * Filter, which DeveloperApplication to fetch.
     */
    where?: DeveloperApplicationWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of DeveloperApplications to fetch.
     */
    orderBy?: DeveloperApplicationOrderByWithRelationInput | DeveloperApplicationOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for DeveloperApplications.
     */
    cursor?: DeveloperApplicationWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` DeveloperApplications from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` DeveloperApplications.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of DeveloperApplications.
     */
    distinct?: DeveloperApplicationScalarFieldEnum | DeveloperApplicationScalarFieldEnum[]
  }

  /**
   * DeveloperApplication findFirstOrThrow
   */
  export type DeveloperApplicationFindFirstOrThrowArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * Filter, which DeveloperApplication to fetch.
     */
    where?: DeveloperApplicationWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of DeveloperApplications to fetch.
     */
    orderBy?: DeveloperApplicationOrderByWithRelationInput | DeveloperApplicationOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for searching for DeveloperApplications.
     */
    cursor?: DeveloperApplicationWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` DeveloperApplications from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` DeveloperApplications.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of DeveloperApplications.
     */
    distinct?: DeveloperApplicationScalarFieldEnum | DeveloperApplicationScalarFieldEnum[]
  }

  /**
   * DeveloperApplication findMany
   */
  export type DeveloperApplicationFindManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * Filter, which DeveloperApplications to fetch.
     */
    where?: DeveloperApplicationWhereInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/sorting Sorting Docs}
     * 
     * Determine the order of DeveloperApplications to fetch.
     */
    orderBy?: DeveloperApplicationOrderByWithRelationInput | DeveloperApplicationOrderByWithRelationInput[]
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination#cursor-based-pagination Cursor Docs}
     * 
     * Sets the position for listing DeveloperApplications.
     */
    cursor?: DeveloperApplicationWhereUniqueInput
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Take `±n` DeveloperApplications from the position of the cursor.
     */
    take?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/pagination Pagination Docs}
     * 
     * Skip the first `n` DeveloperApplications.
     */
    skip?: number
    /**
     * {@link https://www.prisma.io/docs/concepts/components/prisma-client/distinct Distinct Docs}
     * 
     * Filter by unique combinations of DeveloperApplications.
     */
    distinct?: DeveloperApplicationScalarFieldEnum | DeveloperApplicationScalarFieldEnum[]
  }

  /**
   * DeveloperApplication create
   */
  export type DeveloperApplicationCreateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * The data needed to create a DeveloperApplication.
     */
    data: XOR<DeveloperApplicationCreateInput, DeveloperApplicationUncheckedCreateInput>
  }

  /**
   * DeveloperApplication createMany
   */
  export type DeveloperApplicationCreateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to create many DeveloperApplications.
     */
    data: DeveloperApplicationCreateManyInput | DeveloperApplicationCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * DeveloperApplication createManyAndReturn
   */
  export type DeveloperApplicationCreateManyAndReturnArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelectCreateManyAndReturn<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * The data used to create many DeveloperApplications.
     */
    data: DeveloperApplicationCreateManyInput | DeveloperApplicationCreateManyInput[]
    skipDuplicates?: boolean
  }

  /**
   * DeveloperApplication update
   */
  export type DeveloperApplicationUpdateArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * The data needed to update a DeveloperApplication.
     */
    data: XOR<DeveloperApplicationUpdateInput, DeveloperApplicationUncheckedUpdateInput>
    /**
     * Choose, which DeveloperApplication to update.
     */
    where: DeveloperApplicationWhereUniqueInput
  }

  /**
   * DeveloperApplication updateMany
   */
  export type DeveloperApplicationUpdateManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * The data used to update DeveloperApplications.
     */
    data: XOR<DeveloperApplicationUpdateManyMutationInput, DeveloperApplicationUncheckedUpdateManyInput>
    /**
     * Filter which DeveloperApplications to update
     */
    where?: DeveloperApplicationWhereInput
    /**
     * Limit how many DeveloperApplications to update.
     */
    limit?: number
  }

  /**
   * DeveloperApplication updateManyAndReturn
   */
  export type DeveloperApplicationUpdateManyAndReturnArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelectUpdateManyAndReturn<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * The data used to update DeveloperApplications.
     */
    data: XOR<DeveloperApplicationUpdateManyMutationInput, DeveloperApplicationUncheckedUpdateManyInput>
    /**
     * Filter which DeveloperApplications to update
     */
    where?: DeveloperApplicationWhereInput
    /**
     * Limit how many DeveloperApplications to update.
     */
    limit?: number
  }

  /**
   * DeveloperApplication upsert
   */
  export type DeveloperApplicationUpsertArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * The filter to search for the DeveloperApplication to update in case it exists.
     */
    where: DeveloperApplicationWhereUniqueInput
    /**
     * In case the DeveloperApplication found by the `where` argument doesn't exist, create a new DeveloperApplication with this data.
     */
    create: XOR<DeveloperApplicationCreateInput, DeveloperApplicationUncheckedCreateInput>
    /**
     * In case the DeveloperApplication was found with the provided `where` argument, update it with this data.
     */
    update: XOR<DeveloperApplicationUpdateInput, DeveloperApplicationUncheckedUpdateInput>
  }

  /**
   * DeveloperApplication delete
   */
  export type DeveloperApplicationDeleteArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
    /**
     * Filter which DeveloperApplication to delete.
     */
    where: DeveloperApplicationWhereUniqueInput
  }

  /**
   * DeveloperApplication deleteMany
   */
  export type DeveloperApplicationDeleteManyArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Filter which DeveloperApplications to delete
     */
    where?: DeveloperApplicationWhereInput
    /**
     * Limit how many DeveloperApplications to delete.
     */
    limit?: number
  }

  /**
   * DeveloperApplication without action
   */
  export type DeveloperApplicationDefaultArgs<ExtArgs extends $Extensions.InternalArgs = $Extensions.DefaultArgs> = {
    /**
     * Select specific fields to fetch from the DeveloperApplication
     */
    select?: DeveloperApplicationSelect<ExtArgs> | null
    /**
     * Omit specific fields from the DeveloperApplication
     */
    omit?: DeveloperApplicationOmit<ExtArgs> | null
  }


  /**
   * Enums
   */

  export const TransactionIsolationLevel: {
    ReadUncommitted: 'ReadUncommitted',
    ReadCommitted: 'ReadCommitted',
    RepeatableRead: 'RepeatableRead',
    Serializable: 'Serializable'
  };

  export type TransactionIsolationLevel = (typeof TransactionIsolationLevel)[keyof typeof TransactionIsolationLevel]


  export const DeveloperApplicationScalarFieldEnum: {
    id: 'id',
    caseRef: 'caseRef',
    state: 'state',
    applicantName: 'applicantName',
    applicantEmail: 'applicantEmail',
    githubUsername: 'githubUsername',
    location: 'location',
    yearsExperience: 'yearsExperience',
    primaryLanguage: 'primaryLanguage',
    frameworks: 'frameworks',
    motivation: 'motivation',
    reviewerNotes: 'reviewerNotes',
    reviewerDecision: 'reviewerDecision',
    submittedById: 'submittedById',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt'
  };

  export type DeveloperApplicationScalarFieldEnum = (typeof DeveloperApplicationScalarFieldEnum)[keyof typeof DeveloperApplicationScalarFieldEnum]


  export const SortOrder: {
    asc: 'asc',
    desc: 'desc'
  };

  export type SortOrder = (typeof SortOrder)[keyof typeof SortOrder]


  export const QueryMode: {
    default: 'default',
    insensitive: 'insensitive'
  };

  export type QueryMode = (typeof QueryMode)[keyof typeof QueryMode]


  export const NullsOrder: {
    first: 'first',
    last: 'last'
  };

  export type NullsOrder = (typeof NullsOrder)[keyof typeof NullsOrder]


  /**
   * Field references
   */


  /**
   * Reference to a field of type 'String'
   */
  export type StringFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'String'>
    


  /**
   * Reference to a field of type 'String[]'
   */
  export type ListStringFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'String[]'>
    


  /**
   * Reference to a field of type 'Int'
   */
  export type IntFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'Int'>
    


  /**
   * Reference to a field of type 'Int[]'
   */
  export type ListIntFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'Int[]'>
    


  /**
   * Reference to a field of type 'DateTime'
   */
  export type DateTimeFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'DateTime'>
    


  /**
   * Reference to a field of type 'DateTime[]'
   */
  export type ListDateTimeFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'DateTime[]'>
    


  /**
   * Reference to a field of type 'Float'
   */
  export type FloatFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'Float'>
    


  /**
   * Reference to a field of type 'Float[]'
   */
  export type ListFloatFieldRefInput<$PrismaModel> = FieldRefInputType<$PrismaModel, 'Float[]'>
    
  /**
   * Deep Input Types
   */


  export type DeveloperApplicationWhereInput = {
    AND?: DeveloperApplicationWhereInput | DeveloperApplicationWhereInput[]
    OR?: DeveloperApplicationWhereInput[]
    NOT?: DeveloperApplicationWhereInput | DeveloperApplicationWhereInput[]
    id?: StringFilter<"DeveloperApplication"> | string
    caseRef?: StringNullableFilter<"DeveloperApplication"> | string | null
    state?: StringFilter<"DeveloperApplication"> | string
    applicantName?: StringNullableFilter<"DeveloperApplication"> | string | null
    applicantEmail?: StringNullableFilter<"DeveloperApplication"> | string | null
    githubUsername?: StringNullableFilter<"DeveloperApplication"> | string | null
    location?: StringNullableFilter<"DeveloperApplication"> | string | null
    yearsExperience?: IntNullableFilter<"DeveloperApplication"> | number | null
    primaryLanguage?: StringNullableFilter<"DeveloperApplication"> | string | null
    frameworks?: StringNullableListFilter<"DeveloperApplication">
    motivation?: StringNullableFilter<"DeveloperApplication"> | string | null
    reviewerNotes?: StringNullableFilter<"DeveloperApplication"> | string | null
    reviewerDecision?: StringNullableFilter<"DeveloperApplication"> | string | null
    submittedById?: StringNullableFilter<"DeveloperApplication"> | string | null
    createdAt?: DateTimeFilter<"DeveloperApplication"> | Date | string
    updatedAt?: DateTimeFilter<"DeveloperApplication"> | Date | string
  }

  export type DeveloperApplicationOrderByWithRelationInput = {
    id?: SortOrder
    caseRef?: SortOrderInput | SortOrder
    state?: SortOrder
    applicantName?: SortOrderInput | SortOrder
    applicantEmail?: SortOrderInput | SortOrder
    githubUsername?: SortOrderInput | SortOrder
    location?: SortOrderInput | SortOrder
    yearsExperience?: SortOrderInput | SortOrder
    primaryLanguage?: SortOrderInput | SortOrder
    frameworks?: SortOrder
    motivation?: SortOrderInput | SortOrder
    reviewerNotes?: SortOrderInput | SortOrder
    reviewerDecision?: SortOrderInput | SortOrder
    submittedById?: SortOrderInput | SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
  }

  export type DeveloperApplicationWhereUniqueInput = Prisma.AtLeast<{
    id?: string
    caseRef?: string
    AND?: DeveloperApplicationWhereInput | DeveloperApplicationWhereInput[]
    OR?: DeveloperApplicationWhereInput[]
    NOT?: DeveloperApplicationWhereInput | DeveloperApplicationWhereInput[]
    state?: StringFilter<"DeveloperApplication"> | string
    applicantName?: StringNullableFilter<"DeveloperApplication"> | string | null
    applicantEmail?: StringNullableFilter<"DeveloperApplication"> | string | null
    githubUsername?: StringNullableFilter<"DeveloperApplication"> | string | null
    location?: StringNullableFilter<"DeveloperApplication"> | string | null
    yearsExperience?: IntNullableFilter<"DeveloperApplication"> | number | null
    primaryLanguage?: StringNullableFilter<"DeveloperApplication"> | string | null
    frameworks?: StringNullableListFilter<"DeveloperApplication">
    motivation?: StringNullableFilter<"DeveloperApplication"> | string | null
    reviewerNotes?: StringNullableFilter<"DeveloperApplication"> | string | null
    reviewerDecision?: StringNullableFilter<"DeveloperApplication"> | string | null
    submittedById?: StringNullableFilter<"DeveloperApplication"> | string | null
    createdAt?: DateTimeFilter<"DeveloperApplication"> | Date | string
    updatedAt?: DateTimeFilter<"DeveloperApplication"> | Date | string
  }, "id" | "caseRef">

  export type DeveloperApplicationOrderByWithAggregationInput = {
    id?: SortOrder
    caseRef?: SortOrderInput | SortOrder
    state?: SortOrder
    applicantName?: SortOrderInput | SortOrder
    applicantEmail?: SortOrderInput | SortOrder
    githubUsername?: SortOrderInput | SortOrder
    location?: SortOrderInput | SortOrder
    yearsExperience?: SortOrderInput | SortOrder
    primaryLanguage?: SortOrderInput | SortOrder
    frameworks?: SortOrder
    motivation?: SortOrderInput | SortOrder
    reviewerNotes?: SortOrderInput | SortOrder
    reviewerDecision?: SortOrderInput | SortOrder
    submittedById?: SortOrderInput | SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
    _count?: DeveloperApplicationCountOrderByAggregateInput
    _avg?: DeveloperApplicationAvgOrderByAggregateInput
    _max?: DeveloperApplicationMaxOrderByAggregateInput
    _min?: DeveloperApplicationMinOrderByAggregateInput
    _sum?: DeveloperApplicationSumOrderByAggregateInput
  }

  export type DeveloperApplicationScalarWhereWithAggregatesInput = {
    AND?: DeveloperApplicationScalarWhereWithAggregatesInput | DeveloperApplicationScalarWhereWithAggregatesInput[]
    OR?: DeveloperApplicationScalarWhereWithAggregatesInput[]
    NOT?: DeveloperApplicationScalarWhereWithAggregatesInput | DeveloperApplicationScalarWhereWithAggregatesInput[]
    id?: StringWithAggregatesFilter<"DeveloperApplication"> | string
    caseRef?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    state?: StringWithAggregatesFilter<"DeveloperApplication"> | string
    applicantName?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    applicantEmail?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    githubUsername?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    location?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    yearsExperience?: IntNullableWithAggregatesFilter<"DeveloperApplication"> | number | null
    primaryLanguage?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    frameworks?: StringNullableListFilter<"DeveloperApplication">
    motivation?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    reviewerNotes?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    reviewerDecision?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    submittedById?: StringNullableWithAggregatesFilter<"DeveloperApplication"> | string | null
    createdAt?: DateTimeWithAggregatesFilter<"DeveloperApplication"> | Date | string
    updatedAt?: DateTimeWithAggregatesFilter<"DeveloperApplication"> | Date | string
  }

  export type DeveloperApplicationCreateInput = {
    id?: string
    caseRef?: string | null
    state: string
    applicantName?: string | null
    applicantEmail?: string | null
    githubUsername?: string | null
    location?: string | null
    yearsExperience?: number | null
    primaryLanguage?: string | null
    frameworks?: DeveloperApplicationCreateframeworksInput | string[]
    motivation?: string | null
    reviewerNotes?: string | null
    reviewerDecision?: string | null
    submittedById?: string | null
    createdAt?: Date | string
    updatedAt?: Date | string
  }

  export type DeveloperApplicationUncheckedCreateInput = {
    id?: string
    caseRef?: string | null
    state: string
    applicantName?: string | null
    applicantEmail?: string | null
    githubUsername?: string | null
    location?: string | null
    yearsExperience?: number | null
    primaryLanguage?: string | null
    frameworks?: DeveloperApplicationCreateframeworksInput | string[]
    motivation?: string | null
    reviewerNotes?: string | null
    reviewerDecision?: string | null
    submittedById?: string | null
    createdAt?: Date | string
    updatedAt?: Date | string
  }

  export type DeveloperApplicationUpdateInput = {
    id?: StringFieldUpdateOperationsInput | string
    caseRef?: NullableStringFieldUpdateOperationsInput | string | null
    state?: StringFieldUpdateOperationsInput | string
    applicantName?: NullableStringFieldUpdateOperationsInput | string | null
    applicantEmail?: NullableStringFieldUpdateOperationsInput | string | null
    githubUsername?: NullableStringFieldUpdateOperationsInput | string | null
    location?: NullableStringFieldUpdateOperationsInput | string | null
    yearsExperience?: NullableIntFieldUpdateOperationsInput | number | null
    primaryLanguage?: NullableStringFieldUpdateOperationsInput | string | null
    frameworks?: DeveloperApplicationUpdateframeworksInput | string[]
    motivation?: NullableStringFieldUpdateOperationsInput | string | null
    reviewerNotes?: NullableStringFieldUpdateOperationsInput | string | null
    reviewerDecision?: NullableStringFieldUpdateOperationsInput | string | null
    submittedById?: NullableStringFieldUpdateOperationsInput | string | null
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type DeveloperApplicationUncheckedUpdateInput = {
    id?: StringFieldUpdateOperationsInput | string
    caseRef?: NullableStringFieldUpdateOperationsInput | string | null
    state?: StringFieldUpdateOperationsInput | string
    applicantName?: NullableStringFieldUpdateOperationsInput | string | null
    applicantEmail?: NullableStringFieldUpdateOperationsInput | string | null
    githubUsername?: NullableStringFieldUpdateOperationsInput | string | null
    location?: NullableStringFieldUpdateOperationsInput | string | null
    yearsExperience?: NullableIntFieldUpdateOperationsInput | number | null
    primaryLanguage?: NullableStringFieldUpdateOperationsInput | string | null
    frameworks?: DeveloperApplicationUpdateframeworksInput | string[]
    motivation?: NullableStringFieldUpdateOperationsInput | string | null
    reviewerNotes?: NullableStringFieldUpdateOperationsInput | string | null
    reviewerDecision?: NullableStringFieldUpdateOperationsInput | string | null
    submittedById?: NullableStringFieldUpdateOperationsInput | string | null
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type DeveloperApplicationCreateManyInput = {
    id?: string
    caseRef?: string | null
    state: string
    applicantName?: string | null
    applicantEmail?: string | null
    githubUsername?: string | null
    location?: string | null
    yearsExperience?: number | null
    primaryLanguage?: string | null
    frameworks?: DeveloperApplicationCreateframeworksInput | string[]
    motivation?: string | null
    reviewerNotes?: string | null
    reviewerDecision?: string | null
    submittedById?: string | null
    createdAt?: Date | string
    updatedAt?: Date | string
  }

  export type DeveloperApplicationUpdateManyMutationInput = {
    id?: StringFieldUpdateOperationsInput | string
    caseRef?: NullableStringFieldUpdateOperationsInput | string | null
    state?: StringFieldUpdateOperationsInput | string
    applicantName?: NullableStringFieldUpdateOperationsInput | string | null
    applicantEmail?: NullableStringFieldUpdateOperationsInput | string | null
    githubUsername?: NullableStringFieldUpdateOperationsInput | string | null
    location?: NullableStringFieldUpdateOperationsInput | string | null
    yearsExperience?: NullableIntFieldUpdateOperationsInput | number | null
    primaryLanguage?: NullableStringFieldUpdateOperationsInput | string | null
    frameworks?: DeveloperApplicationUpdateframeworksInput | string[]
    motivation?: NullableStringFieldUpdateOperationsInput | string | null
    reviewerNotes?: NullableStringFieldUpdateOperationsInput | string | null
    reviewerDecision?: NullableStringFieldUpdateOperationsInput | string | null
    submittedById?: NullableStringFieldUpdateOperationsInput | string | null
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type DeveloperApplicationUncheckedUpdateManyInput = {
    id?: StringFieldUpdateOperationsInput | string
    caseRef?: NullableStringFieldUpdateOperationsInput | string | null
    state?: StringFieldUpdateOperationsInput | string
    applicantName?: NullableStringFieldUpdateOperationsInput | string | null
    applicantEmail?: NullableStringFieldUpdateOperationsInput | string | null
    githubUsername?: NullableStringFieldUpdateOperationsInput | string | null
    location?: NullableStringFieldUpdateOperationsInput | string | null
    yearsExperience?: NullableIntFieldUpdateOperationsInput | number | null
    primaryLanguage?: NullableStringFieldUpdateOperationsInput | string | null
    frameworks?: DeveloperApplicationUpdateframeworksInput | string[]
    motivation?: NullableStringFieldUpdateOperationsInput | string | null
    reviewerNotes?: NullableStringFieldUpdateOperationsInput | string | null
    reviewerDecision?: NullableStringFieldUpdateOperationsInput | string | null
    submittedById?: NullableStringFieldUpdateOperationsInput | string | null
    createdAt?: DateTimeFieldUpdateOperationsInput | Date | string
    updatedAt?: DateTimeFieldUpdateOperationsInput | Date | string
  }

  export type StringFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel>
    in?: string[] | ListStringFieldRefInput<$PrismaModel>
    notIn?: string[] | ListStringFieldRefInput<$PrismaModel>
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    mode?: QueryMode
    not?: NestedStringFilter<$PrismaModel> | string
  }

  export type StringNullableFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel> | null
    in?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    notIn?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    mode?: QueryMode
    not?: NestedStringNullableFilter<$PrismaModel> | string | null
  }

  export type IntNullableFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel> | null
    in?: number[] | ListIntFieldRefInput<$PrismaModel> | null
    notIn?: number[] | ListIntFieldRefInput<$PrismaModel> | null
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntNullableFilter<$PrismaModel> | number | null
  }

  export type StringNullableListFilter<$PrismaModel = never> = {
    equals?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    has?: string | StringFieldRefInput<$PrismaModel> | null
    hasEvery?: string[] | ListStringFieldRefInput<$PrismaModel>
    hasSome?: string[] | ListStringFieldRefInput<$PrismaModel>
    isEmpty?: boolean
  }

  export type DateTimeFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    in?: Date[] | string[] | ListDateTimeFieldRefInput<$PrismaModel>
    notIn?: Date[] | string[] | ListDateTimeFieldRefInput<$PrismaModel>
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeFilter<$PrismaModel> | Date | string
  }

  export type SortOrderInput = {
    sort: SortOrder
    nulls?: NullsOrder
  }

  export type DeveloperApplicationCountOrderByAggregateInput = {
    id?: SortOrder
    caseRef?: SortOrder
    state?: SortOrder
    applicantName?: SortOrder
    applicantEmail?: SortOrder
    githubUsername?: SortOrder
    location?: SortOrder
    yearsExperience?: SortOrder
    primaryLanguage?: SortOrder
    frameworks?: SortOrder
    motivation?: SortOrder
    reviewerNotes?: SortOrder
    reviewerDecision?: SortOrder
    submittedById?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
  }

  export type DeveloperApplicationAvgOrderByAggregateInput = {
    yearsExperience?: SortOrder
  }

  export type DeveloperApplicationMaxOrderByAggregateInput = {
    id?: SortOrder
    caseRef?: SortOrder
    state?: SortOrder
    applicantName?: SortOrder
    applicantEmail?: SortOrder
    githubUsername?: SortOrder
    location?: SortOrder
    yearsExperience?: SortOrder
    primaryLanguage?: SortOrder
    motivation?: SortOrder
    reviewerNotes?: SortOrder
    reviewerDecision?: SortOrder
    submittedById?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
  }

  export type DeveloperApplicationMinOrderByAggregateInput = {
    id?: SortOrder
    caseRef?: SortOrder
    state?: SortOrder
    applicantName?: SortOrder
    applicantEmail?: SortOrder
    githubUsername?: SortOrder
    location?: SortOrder
    yearsExperience?: SortOrder
    primaryLanguage?: SortOrder
    motivation?: SortOrder
    reviewerNotes?: SortOrder
    reviewerDecision?: SortOrder
    submittedById?: SortOrder
    createdAt?: SortOrder
    updatedAt?: SortOrder
  }

  export type DeveloperApplicationSumOrderByAggregateInput = {
    yearsExperience?: SortOrder
  }

  export type StringWithAggregatesFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel>
    in?: string[] | ListStringFieldRefInput<$PrismaModel>
    notIn?: string[] | ListStringFieldRefInput<$PrismaModel>
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    mode?: QueryMode
    not?: NestedStringWithAggregatesFilter<$PrismaModel> | string
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedStringFilter<$PrismaModel>
    _max?: NestedStringFilter<$PrismaModel>
  }

  export type StringNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel> | null
    in?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    notIn?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    mode?: QueryMode
    not?: NestedStringNullableWithAggregatesFilter<$PrismaModel> | string | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedStringNullableFilter<$PrismaModel>
    _max?: NestedStringNullableFilter<$PrismaModel>
  }

  export type IntNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel> | null
    in?: number[] | ListIntFieldRefInput<$PrismaModel> | null
    notIn?: number[] | ListIntFieldRefInput<$PrismaModel> | null
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntNullableWithAggregatesFilter<$PrismaModel> | number | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _avg?: NestedFloatNullableFilter<$PrismaModel>
    _sum?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedIntNullableFilter<$PrismaModel>
    _max?: NestedIntNullableFilter<$PrismaModel>
  }

  export type DateTimeWithAggregatesFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    in?: Date[] | string[] | ListDateTimeFieldRefInput<$PrismaModel>
    notIn?: Date[] | string[] | ListDateTimeFieldRefInput<$PrismaModel>
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeWithAggregatesFilter<$PrismaModel> | Date | string
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedDateTimeFilter<$PrismaModel>
    _max?: NestedDateTimeFilter<$PrismaModel>
  }

  export type DeveloperApplicationCreateframeworksInput = {
    set: string[]
  }

  export type StringFieldUpdateOperationsInput = {
    set?: string
  }

  export type NullableStringFieldUpdateOperationsInput = {
    set?: string | null
  }

  export type NullableIntFieldUpdateOperationsInput = {
    set?: number | null
    increment?: number
    decrement?: number
    multiply?: number
    divide?: number
  }

  export type DeveloperApplicationUpdateframeworksInput = {
    set?: string[]
    push?: string | string[]
  }

  export type DateTimeFieldUpdateOperationsInput = {
    set?: Date | string
  }

  export type NestedStringFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel>
    in?: string[] | ListStringFieldRefInput<$PrismaModel>
    notIn?: string[] | ListStringFieldRefInput<$PrismaModel>
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    not?: NestedStringFilter<$PrismaModel> | string
  }

  export type NestedStringNullableFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel> | null
    in?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    notIn?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    not?: NestedStringNullableFilter<$PrismaModel> | string | null
  }

  export type NestedIntNullableFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel> | null
    in?: number[] | ListIntFieldRefInput<$PrismaModel> | null
    notIn?: number[] | ListIntFieldRefInput<$PrismaModel> | null
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntNullableFilter<$PrismaModel> | number | null
  }

  export type NestedDateTimeFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    in?: Date[] | string[] | ListDateTimeFieldRefInput<$PrismaModel>
    notIn?: Date[] | string[] | ListDateTimeFieldRefInput<$PrismaModel>
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeFilter<$PrismaModel> | Date | string
  }

  export type NestedStringWithAggregatesFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel>
    in?: string[] | ListStringFieldRefInput<$PrismaModel>
    notIn?: string[] | ListStringFieldRefInput<$PrismaModel>
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    not?: NestedStringWithAggregatesFilter<$PrismaModel> | string
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedStringFilter<$PrismaModel>
    _max?: NestedStringFilter<$PrismaModel>
  }

  export type NestedIntFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel>
    in?: number[] | ListIntFieldRefInput<$PrismaModel>
    notIn?: number[] | ListIntFieldRefInput<$PrismaModel>
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntFilter<$PrismaModel> | number
  }

  export type NestedStringNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: string | StringFieldRefInput<$PrismaModel> | null
    in?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    notIn?: string[] | ListStringFieldRefInput<$PrismaModel> | null
    lt?: string | StringFieldRefInput<$PrismaModel>
    lte?: string | StringFieldRefInput<$PrismaModel>
    gt?: string | StringFieldRefInput<$PrismaModel>
    gte?: string | StringFieldRefInput<$PrismaModel>
    contains?: string | StringFieldRefInput<$PrismaModel>
    startsWith?: string | StringFieldRefInput<$PrismaModel>
    endsWith?: string | StringFieldRefInput<$PrismaModel>
    not?: NestedStringNullableWithAggregatesFilter<$PrismaModel> | string | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedStringNullableFilter<$PrismaModel>
    _max?: NestedStringNullableFilter<$PrismaModel>
  }

  export type NestedIntNullableWithAggregatesFilter<$PrismaModel = never> = {
    equals?: number | IntFieldRefInput<$PrismaModel> | null
    in?: number[] | ListIntFieldRefInput<$PrismaModel> | null
    notIn?: number[] | ListIntFieldRefInput<$PrismaModel> | null
    lt?: number | IntFieldRefInput<$PrismaModel>
    lte?: number | IntFieldRefInput<$PrismaModel>
    gt?: number | IntFieldRefInput<$PrismaModel>
    gte?: number | IntFieldRefInput<$PrismaModel>
    not?: NestedIntNullableWithAggregatesFilter<$PrismaModel> | number | null
    _count?: NestedIntNullableFilter<$PrismaModel>
    _avg?: NestedFloatNullableFilter<$PrismaModel>
    _sum?: NestedIntNullableFilter<$PrismaModel>
    _min?: NestedIntNullableFilter<$PrismaModel>
    _max?: NestedIntNullableFilter<$PrismaModel>
  }

  export type NestedFloatNullableFilter<$PrismaModel = never> = {
    equals?: number | FloatFieldRefInput<$PrismaModel> | null
    in?: number[] | ListFloatFieldRefInput<$PrismaModel> | null
    notIn?: number[] | ListFloatFieldRefInput<$PrismaModel> | null
    lt?: number | FloatFieldRefInput<$PrismaModel>
    lte?: number | FloatFieldRefInput<$PrismaModel>
    gt?: number | FloatFieldRefInput<$PrismaModel>
    gte?: number | FloatFieldRefInput<$PrismaModel>
    not?: NestedFloatNullableFilter<$PrismaModel> | number | null
  }

  export type NestedDateTimeWithAggregatesFilter<$PrismaModel = never> = {
    equals?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    in?: Date[] | string[] | ListDateTimeFieldRefInput<$PrismaModel>
    notIn?: Date[] | string[] | ListDateTimeFieldRefInput<$PrismaModel>
    lt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    lte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gt?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    gte?: Date | string | DateTimeFieldRefInput<$PrismaModel>
    not?: NestedDateTimeWithAggregatesFilter<$PrismaModel> | Date | string
    _count?: NestedIntFilter<$PrismaModel>
    _min?: NestedDateTimeFilter<$PrismaModel>
    _max?: NestedDateTimeFilter<$PrismaModel>
  }



  /**
   * Batch Payload for updateMany & deleteMany & createMany
   */

  export type BatchPayload = {
    count: number
  }

  /**
   * DMMF
   */
  export const dmmf: runtime.BaseDMMF
}