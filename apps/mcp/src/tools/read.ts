import { dispatch, type ToolInput, type ToolName } from '@watchdog-sec/core/tools'
import { type ToolContext, unreachable } from '../context.ts'
import { sweepData, toMcp } from './common.ts'

/** A tool answered wholly by the shared dispatcher, from the cached feed. */
export function dispatchHandler<N extends Exclude<ToolName, 'scan_dependencies'>>(
  ctx: ToolContext,
  name: N,
) {
  return async (args: ToolInput<N>) => {
    let read
    try {
      read = await ctx.feed.read()
    } catch (err) {
      return unreachable(err)
    }
    return toMcp(dispatch(name, args, sweepData(read, ctx.feed.feedUrl, ctx.deps.now())))
  }
}
