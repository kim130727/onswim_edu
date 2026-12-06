import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  framework: "@storybook/react-vite",
  stories: ["../stories/**/*.stories.tsx"],
  staticDirs: ["../public"],
  viteFinal(config) {
    return { ...config, server: { ...config.server, proxy: {} } };
  },
};

export default config;
