if (!/^pnpm\/11\.17\.0(?:\s|$)/.test(process.env.npm_config_user_agent ?? '')) {
  console.error('Usa pnpm 11.17.0 para instalar las dependencias de este repositorio.');
  process.exit(1);
}
