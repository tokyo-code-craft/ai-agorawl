// CDKアプリ。開発初期は DataStack と EngineStack のみ(docs/01-architecture/README.md)
import { App } from 'aws-cdk-lib';
import { DataStack } from '../lib/data-stack';
import { EngineStack } from '../lib/engine-stack';

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION };

const data = new DataStack(app, 'AgorawlData', { env });
new EngineStack(app, 'AgorawlEngine', { env, data });
