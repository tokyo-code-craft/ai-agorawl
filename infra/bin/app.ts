// CDKアプリ。スタックの分割と作る順は docs/01-architecture/README.md「CDKスタック分割」
import { App } from 'aws-cdk-lib';
import { ApiStack } from '../lib/api-stack';
import { AuthStack } from '../lib/auth-stack';
import { DataStack } from '../lib/data-stack';
import { EngineStack } from '../lib/engine-stack';
import { RealtimeStack } from '../lib/realtime-stack';

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION };

const data = new DataStack(app, 'AgorawlData', { env });
const engine = new EngineStack(app, 'AgorawlEngine', { env, data });
const auth = new AuthStack(app, 'AgorawlAuth', { env });
new ApiStack(app, 'AgorawlApi', { env, auth, data, engine });
new RealtimeStack(app, 'AgorawlRealtime', { env, auth, data });
