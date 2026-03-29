import { registerCommand, type CommandContext } from './registry.js';
import Conf from 'conf';
import chalk from 'chalk';

registerCommand({
    name: 'ignore',
    description: 'Manage ignored nodes to speed up sync or hide large subtrees',
    usage: 'ignore [add|rm|ls] [node_name]',
    handler: async (session, { args }: CommandContext) => {
        const config = new Conf<{ ignoredNodes: string[] }>({
            projectName: 'workflowycli',
            defaults: { ignoredNodes: ['Archive'] }
        });

        const action = args[0] || 'ls';
        const nodeName = args.slice(1).join(' ').trim();

        const ignored = config.get('ignoredNodes') || [];

        const applyIgnoredNodes = async (nextIgnored: string[], successMessage: string): Promise<void> => {
            const previousIgnored = [...ignored];
            config.set('ignoredNodes', nextIgnored);

            try {
                console.log(chalk.yellow('Refreshing tree to apply changes...'));
                await session.forceSync(true);
                console.log(chalk.green(successMessage));
            } catch (error: any) {
                config.set('ignoredNodes', previousIgnored);
                console.error(chalk.red(`Failed to refresh tree: ${error.message}`));
                console.error(chalk.yellow('Kept the previous ignore list and existing cache unchanged.'));
            }
        };
        
        switch (action) {
            case 'add':
                if (!nodeName) {
                    console.error(chalk.red('Please provide a node name to ignore.'));
                    return;
                }
                if (!ignored.map((n: string) => n.toLowerCase()).includes(nodeName.toLowerCase())) {
                    await applyIgnoredNodes([...ignored, nodeName], `Added "${nodeName}" to ignored nodes.`);
                } else {
                    console.log(`"${nodeName}" is already ignored.`);
                }
                break;
            case 'rm':
            case 'remove':
                if (!nodeName) {
                    console.error(chalk.red('Please provide a node name to remove.'));
                    return;
                }
                const filtered = ignored.filter((n: string) => n.toLowerCase() !== nodeName.toLowerCase());
                if (filtered.length !== ignored.length) {
                    await applyIgnoredNodes(filtered, `Removed "${nodeName}" from ignored nodes.`);
                } else {
                    console.log(`"${nodeName}" was not found in ignored nodes.`);
                }
                break;
            case 'ls':
            case 'list':
                console.log(chalk.cyan('Ignored Nodes:'));
                if (ignored.length === 0) {
                    console.log('  (None)');
                } else {
                    ignored.forEach((n: string) => console.log(`  - ${n}`));
                }
                break;
            default:
                console.error(chalk.red(`Unknown action: ${action}. Use 'add', 'rm', or 'ls'.`));
        }
    }
});
