/**
 * The dependency lists a package.json, or a project in a JavaScript lockfile, can carry: each lists
 * Direct dependencies. A leaf module, so the Scan and its JavaScript lockfile parsers share it
 * without importing each other.
 */
export const DEP_LISTS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const
