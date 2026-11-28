import type { McpServer } from '@modelcontextprotocol/server'
import { SCAN_FORMATS } from '@watchdog-sec/core'
import * as z from 'zod/v4'

export function registerCheckRepo(server: McpServer): void {
  server.registerPrompt(
    'check_repo',
    {
      title: 'Check this repo against watchdog',
      description:
        "Scan the repo's dependency files against watchdog's feed and report what to upgrade, Exploited first.",
      argsSchema: z.object({
        path: z.string().optional().describe('The folder to check. Default: the current one (.)'),
        checkOsv: z
          .enum(['true', 'false'])
          .optional()
          .describe(
            'Also ask OSV.dev, which sends package names and versions to api.osv.dev. Default false.',
          ),
      }),
    },
    ({ path = '.', checkOsv = 'false' }) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: [
              `Check the dependencies under \`${path}\` against watchdog's Threat feed.`,
              '',
              `1. Find the dependency files under \`${path}\` whose name is one of ${SCAN_FORMATS.map(f => `\`${f}\``).join(', ')}. Skip \`node_modules\`, \`vendor\` and \`.git\`.`,
              `2. Call \`scan_dependencies\` once, with all their paths in \`paths\`${checkOsv === 'true' ? ' and `checkOsv: true`' : ''}.`,
              '3. Report the findings in Risk order, as the tool returns them: the Exploited ones first, each with its `cmd` (or "no fixed version known").',
              '4. Call `get_threat` only for the Exploited findings, to give their KEV required action (`kevAction`).',
              '5. Do not edit any file unless I ask you to.',
            ].join('\n'),
          },
        },
      ],
    }),
  )
}
