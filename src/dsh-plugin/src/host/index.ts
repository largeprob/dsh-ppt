import { registerRoutes } from "./routes.js";
import { registerSkill } from "./skill.js";
import { registerTools } from "./tools.js";

interface PluginConfig {
  templatesDir?: string;
  creationsDir?: string;
  cliPath?: string;
}

export function apply(ctx: any, config: PluginConfig = {}): void {
  ctx.inject(["webServer"], (webCtx: any) => {
    webCtx.effect(() => {
      const disposers = registerRoutes(webCtx, config);
      return () => {
        for (const dispose of disposers) dispose();
      };
    }, "dsh-ppt: routes");
  });

  ctx.inject(["tools"], (toolsCtx: any) => {
    const disposers = registerTools(toolsCtx, config);
    try {
      toolsCtx.effect(() => () => {
        for (const dispose of disposers) dispose();
      }, "dsh-ppt: tools");
    } finally {
      // effect owns the lifetime; nothing else to do
    }
  });

  ctx.inject(["skills"], (skillsCtx: any) => {
    skillsCtx.effect(() => registerSkill(skillsCtx), "dsh-ppt: skill");
  });
}
