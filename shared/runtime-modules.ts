/** Distribution list for the declarative runtime's complete module graph.
 * A regression test checks this against transitive imports, not just known names.
 */
import files from "../runtime/module-files.json" with { type: "json" };
export const RUNTIME_MODULES: readonly string[] = files;
