import { config, Target } from './config';
import merge from 'ts-deepmerge';
import { register } from 'esbuild-register/dist/node';
import logger from './log';
import { relativeToProjectRoot } from './util/relativeToProjectRoot';

export { makeConnectionHandler, EventHandler, BuildResult } from './EventHandler';

export async function help(...args: string[]) {
  console.log('Usage: thind dev [target-name]');
  console.log('  target-name: The name of the target to build for');
  console.log('               If omitted, the first target is used');
  console.log("               Creates a temporary target if it doesn't match any existing targets");
  console.log('Example:');
  console.log('  $ thind dev');
  console.log('  $ thind dev my-target # Connects to my-target as hostname unless it matches an existing target');
}

export async function args(...args: string[]): Promise<[string, Target]> {
  const conf = await config();

  const targets = conf?.targets || {};
  const selected = args[0] || Object.keys(targets)[0];

  if (!selected) {
    throw new Error('No targets defined or selected');
  }
  return [selected, merge(conf?.shared ?? {}, targets[selected] ?? {})];
}

class BuildStep<Result = unknown> {
  /**
   * The function that is the atomic unit of work.
   *
   * Updates the result property.
   */
  readonly run: () => void;

  /**
   * The steps that must be notified when this step completes.
   */
  private dependents: BuildStep[] = [];
  /**
   * The steps that must be completed before this step can run.
   */
  private dependencies: BuildStep[] = [];
  /**
   * The steps that get started when this step completes.
   */
  private triggers: BuildStep[] = [];

  /**
   * A longer description of the step.
   */
  public description: string = '';

  public result: Promise<Result> | undefined;

  constructor(
    /**
     * The name of the step.
     */
    readonly name: string,

    /**
     * The function that is the atomic unit of work.
     */
    unitOfWork: () => Promise<Result>,

    {
      dependencies,
      triggersFrom,
    }: {
      /**
       * The steps that must be completed before this step can run.
       */
      dependencies?: BuildStep[];
      /**
       * The steps that trigger this step when they complete.
       */
      triggersFrom?: BuildStep[];
    } = {},
  ) {
    dependencies?.forEach(this.addDependency.bind(this));
    triggersFrom?.forEach(this.triggerFrom.bind(this));
    // TODO: Check for duplicate dependencies. Maybe use a Set?

    this.run = () => {
      const oldResult = this.result;
      // TODO: if oldResult is pending, somehow:
      // - cancel it, maybe
      // - make the old promise resolve to the new result

      const r: Promise<Result> = (this.result = Promise.all(
        this.dependencies.map(dependency => dependency.result),
      ).then(() => {
        if (this.result !== r) {
          // Step has been re-triggered before being run. Return the new result.
          logger.debug(`Skipping: ${this.name}`);
          return this.result!;
        }
        logger.info(`Running: ${this.name}`);
        return unitOfWork.bind(this)();
      }));
      this.triggers.forEach(subsequentStep => subsequentStep.run());
    };
  }

  private addDependency(dependency: BuildStep) {
    // Might as well check for this now...
    if (dependency === this) {
      throw new Error('A step cannot depend on itself.');
    }

    // This test should not be needed because of how steps are initialized, but just in case...
    if (dependency.dependencies.includes(this)) {
      throw new Error('A step cannot depend on a step that depends on it.');
      // Note: doesn't check for deeper cycles...
    }

    if (this.dependencies.includes(dependency)) {
      // This step already depends on the dependency. No need to add it again if everything is working correctly.
      if (dependency.dependents.includes(this)) {
        logger.debug(`Removing duplicate dependency: ${this.name}->${dependency.name}`);
        return;
      }

      throw new Error('Dependency chain is broken. Something is very wrong.');
    }

    dependency.dependents.push(this as BuildStep);
    this.dependencies.push(dependency);
  }

  private triggerFrom(parent: BuildStep) {
    parent.triggers.push(this as BuildStep);
    this.addDependency(parent);
  }
}

function watchForServerChanges(triggers: BuildStep) {
  triggers.run();
}

function watchForUIChanges(triggers: BuildStep) {
  triggers.run();
}

function watchForPackageChanges(triggers: BuildStep) {
  triggers.run();
}

export async function thind(name: string, target: Target) {
  logger.info(`Thind Target: ${name}`);

  // See docs/diagram.drawio.svg for a diagram of the build DAG
  if (!target) target = {};

  if (target.devServer === undefined) target.devServer = true;
  if (target.devServer === true)
    target.devServer = {
      entry: 'src/www/index.ts',
    };

  if (target.eventHandler) {
    const { unregister } = register({
      // TODO: Options?
      tsconfigRaw: {
        compilerOptions: {
          /* Visit https://aka.ms/tsconfig to read more about this file */

          /* Projects */
          // "incremental": true,                              /* Save .tsbuildinfo files to allow for incremental compilation of projects. */
          // "composite": true,                                /* Enable constraints that allow a TypeScript project to be used with project references. */
          // "tsBuildInfoFile": "./.tsbuildinfo",              /* Specify the path to .tsbuildinfo incremental compilation file. */
          // "disableSourceOfProjectReferenceRedirect": true,  /* Disable preferring source files instead of declaration files when referencing composite projects. */
          // "disableSolutionSearching": true,                 /* Opt a project out of multi-project reference checking when editing. */
          // "disableReferencedProjectLoad": true,             /* Reduce the number of projects loaded automatically by TypeScript. */

          /* Language and Environment */
          target:
            'es2016' /* Set the JavaScript language version for emitted JavaScript and include compatible library declarations. */,
          // "lib": [],                                        /* Specify a set of bundled library declaration files that describe the target runtime environment. */
          // "jsx": "preserve",                                /* Specify what JSX code is generated. */
          // "experimentalDecorators": true,                   /* Enable experimental support for TC39 stage 2 draft decorators. */
          // "emitDecoratorMetadata": true,                    /* Emit design-type metadata for decorated declarations in source files. */
          // "jsxFactory": "",                                 /* Specify the JSX factory function used when targeting React JSX emit, e.g. 'React.createElement' or 'h'. */
          // "jsxFragmentFactory": "",                         /* Specify the JSX Fragment reference used for fragments when targeting React JSX emit e.g. 'React.Fragment' or 'Fragment'. */
          // "jsxImportSource": "",                            /* Specify module specifier used to import the JSX factory functions when using 'jsx: react-jsx*'. */
          // "reactNamespace": "",                             /* Specify the object invoked for 'createElement'. This only applies when targeting 'react' JSX emit. */
          // "noLib": true,                                    /* Disable including any library files, including the default lib.d.ts. */
          // "useDefineForClassFields": true,                  /* Emit ECMAScript-standard-compliant class fields. */
          // "moduleDetection": "auto",                        /* Control what method is used to detect module-format JS files. */

          /* Modules */
          // module: 'commonjs' /* Specify what module code is generated. */,
          // "rootDir": "./",                                  /* Specify the root folder within your source files. */
          // moduleResolution: 'node' /* Specify how TypeScript looks up a file from a given module specifier. */,
          // "baseUrl": "./",                                  /* Specify the base directory to resolve non-relative module names. */
          // "paths": {},                                      /* Specify a set of entries that re-map imports to additional lookup locations. */
          // "rootDirs": [],                                   /* Allow multiple folders to be treated as one when resolving modules. */
          // "typeRoots": [],                                  /* Specify multiple folders that act like './node_modules/@types'. */
          // "types": [],                                      /* Specify type package names to be included without being referenced in a source file. */
          // "allowUmdGlobalAccess": true,                     /* Allow accessing UMD globals from modules. */
          // "moduleSuffixes": [],                             /* List of file name suffixes to search when resolving a module. */
          // resolveJsonModule: true /* Enable importing .json files. */,
          // "noResolve": true,                                /* Disallow 'import's, 'require's or '<reference>'s from expanding the number of files TypeScript should add to a project. */

          /* JavaScript Support */
          // "allowJs": true,                                  /* Allow JavaScript files to be a part of your program. Use the 'checkJS' option to get errors from these files. */
          // "checkJs": true,                                  /* Enable error reporting in type-checked JavaScript files. */
          // "maxNodeModuleJsDepth": 1,                        /* Specify the maximum folder depth used for checking JavaScript files from 'node_modules'. Only applicable with 'allowJs'. */

          /* Emit */
          // declaration: true /* Generate .d.ts files from TypeScript and JavaScript files in your project. */,
          // declarationMap: true /* Create sourcemaps for d.ts files. */,
          // "emitDeclarationOnly": true,                      /* Only output d.ts files and not JavaScript files. */
          // "sourceMap": true,                                /* Create source map files for emitted JavaScript files. */
          // "outFile": "./",                                  /* Specify a file that bundles all outputs into one JavaScript file. If 'declaration' is true, also designates a file that bundles all .d.ts output. */
          // "outDir": "./",                                   /* Specify an output folder for all emitted files. */
          // "removeComments": true,                           /* Disable emitting comments. */
          // "noEmit": true,                                   /* Disable emitting files from a compilation. */
          // "importHelpers": true,                            /* Allow importing helper functions from tslib once per project, instead of including them per-file. */
          // "importsNotUsedAsValues": "remove",               /* Specify emit/checking behavior for imports that are only used for types. */
          // "downlevelIteration": true,                       /* Emit more compliant, but verbose and less performant JavaScript for iteration. */
          // "sourceRoot": "",                                 /* Specify the root path for debuggers to find the reference source code. */
          // "mapRoot": "",                                    /* Specify the location where debugger should locate map files instead of generated locations. */
          // "inlineSourceMap": true,                          /* Include sourcemap files inside the emitted JavaScript. */
          // "inlineSources": true,                            /* Include source code in the sourcemaps inside the emitted JavaScript. */
          // "emitBOM": true,                                  /* Emit a UTF-8 Byte Order Mark (BOM) in the beginning of output files. */
          // "newLine": "crlf",                                /* Set the newline character for emitting files. */
          // "stripInternal": true,                            /* Disable emitting declarations that have '@internal' in their JSDoc comments. */
          // "noEmitHelpers": true,                            /* Disable generating custom helper functions like '__extends' in compiled output. */
          // "noEmitOnError": true,                            /* Disable emitting files if any type checking errors are reported. */
          // "preserveConstEnums": true,                       /* Disable erasing 'const enum' declarations in generated code. */
          // "declarationDir": "./",                           /* Specify the output directory for generated declaration files. */
          // "preserveValueImports": true,                     /* Preserve unused imported values in the JavaScript output that would otherwise be removed. */

          /* Interop Constraints */
          // "isolatedModules": true,                          /* Ensure that each file can be safely transpiled without relying on other imports. */
          // "allowSyntheticDefaultImports": true,             /* Allow 'import x from y' when a module doesn't have a default export. */
          // esModuleInterop: true /* Emit additional JavaScript to ease support for importing CommonJS modules. This enables 'allowSyntheticDefaultImports' for type compatibility. */,
          // "preserveSymlinks": true,                         /* Disable resolving symlinks to their realpath. This correlates to the same flag in node. */
          // forceConsistentCasingInFileNames: true /* Ensure that casing is correct in imports. */,

          /* Type Checking */
          // strict: true /* Enable all strict type-checking options. */,
          // "noImplicitAny": true,                            /* Enable error reporting for expressions and declarations with an implied 'any' type. */
          // "strictNullChecks": true,                         /* When type checking, take into account 'null' and 'undefined'. */
          // "strictFunctionTypes": true,                      /* When assigning functions, check to ensure parameters and the return values are subtype-compatible. */
          // "strictBindCallApply": true,                      /* Check that the arguments for 'bind', 'call', and 'apply' methods match the original function. */
          // "strictPropertyInitialization": true,             /* Check for class properties that are declared but not set in the constructor. */
          // "noImplicitThis": true,                           /* Enable error reporting when 'this' is given the type 'any'. */
          // "useUnknownInCatchVariables": true,               /* Default catch clause variables as 'unknown' instead of 'any'. */
          // "alwaysStrict": true,                             /* Ensure 'use strict' is always emitted. */
          // "noUnusedLocals": true,                           /* Enable error reporting when local variables aren't read. */
          // "noUnusedParameters": true,                       /* Raise an error when a function parameter isn't read. */
          // "exactOptionalPropertyTypes": true,               /* Interpret optional property types as written, rather than adding 'undefined'. */
          // "noImplicitReturns": true,                        /* Enable error reporting for codepaths that do not explicitly return in a function. */
          // "noFallthroughCasesInSwitch": true,               /* Enable error reporting for fallthrough cases in switch statements. */
          // "noUncheckedIndexedAccess": true,                 /* Add 'undefined' to a type when accessed using an index. */
          // "noImplicitOverride": true,                       /* Ensure overriding members in derived classes are marked with an override modifier. */
          // "noPropertyAccessFromIndexSignature": true,       /* Enforces using indexed accessors for keys declared using an indexed type. */
          // "allowUnusedLabels": true,                        /* Disable error reporting for unused labels. */
          // "allowUnreachableCode": true,                     /* Disable error reporting for unreachable code. */

          /* Completeness */
          // "skipDefaultLibCheck": true,                      /* Skip type checking .d.ts files that are included with TypeScript. */
          // skipLibCheck: true /* Skip type checking all .d.ts files. */,
        },
      },
    });

    const path = relativeToProjectRoot(target.eventHandler);
    logger.debug(`Event Handler Path: ${path}`);

    const eh = await import(path);
    logger.info('Using event handler!!!');
  }

  const server = new BuildStep('Build Server Locally', buildServer);

  const remote = new BuildStep('Connect to Remote', connectToRemote);

  const transferServerStep = new BuildStep('Transfer Server', transferServer, {
    dependencies: [remote],
    triggersFrom: [server],
  });

  const portForwards = new BuildStep('Forward Ports', forwardPorts, { triggersFrom: [remote] });

  let uiStep: BuildStep | undefined;

  if (target.devServer) {
    uiStep = new BuildStep('Build UI Locally', buildUI);
    const transferUIStep = new BuildStep('Transfer UI', transferUI, { dependencies: [remote], triggersFrom: [uiStep] });

    if (target.devServer.serveLocal ?? true) {
      const serveUIStep = new BuildStep('Serve UI Locally', serveUI, {
        dependencies: [portForwards],
        triggersFrom: [uiStep],
      });
    }
  }

  const setup = new BuildStep('Setup Systemd on Remote', setupSystemd, { triggersFrom: [remote] });

  const outputMonitorStep = new BuildStep('Output Monitor', outputMonitor, {
    dependencies: [setup],
    triggersFrom: [remote],
  });

  const transferPackageJsonStep = new BuildStep('Transfer package.json', transferPackageJson, {
    dependencies: [remote],
  });

  const installStep = new BuildStep('Install on Remote', install, {
    dependencies: [remote],
    triggersFrom: [transferPackageJsonStep],
  });

  const startStep = new BuildStep('Start on Remote', start, {
    dependencies: [remote, setup, outputMonitorStep],
    triggersFrom: [installStep, transferServerStep],
  });

  async function buildServer(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function buildUI(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function connectToRemote(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000 + 3000));
    logger.warn(this.name);
  }

  async function transferUI(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function serveUI(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function transferServer(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function forwardPorts(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function setupSystemd(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function outputMonitor(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function transferPackageJson(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function install(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  async function start(this: BuildStep) {
    await new Promise(r => setTimeout(r, Math.random() * 1000));
    logger.warn(this.name);
  }

  remote.run();

  watchForServerChanges(server);
  watchForPackageChanges(transferPackageJsonStep);
  uiStep && watchForUIChanges(uiStep);

  await startStep.result;
  logger.debug('Done');

  await new Promise(r => setTimeout(r, 3000));

  watchForServerChanges(server);
  await startStep.result;
  logger.debug('Done2');
}
