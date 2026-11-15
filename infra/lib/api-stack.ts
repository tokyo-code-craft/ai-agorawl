// HTTP API。仕様: docs/04-app/README.md「HTTP API」
import * as path from 'node:path';
import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import { CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import type { Construct } from 'constructs';
import { DEV_WEB_ORIGIN, type AuthStack } from './auth-stack';
import type { DataStack } from './data-stack';
import { DEBATE_DEFAULTS } from './debate-defaults';
import type { EngineStack } from './engine-stack';
import type { HostingStack } from './hosting-stack';
import type { NotifyStack } from './notify-stack';

const REPO_ROOT = path.join(__dirname, '../..');

export interface ApiStackProps extends StackProps {
  hosting: HostingStack;
  auth: AuthStack;
  data: DataStack;
  engine: EngineStack;
  notify: NotifyStack;
}

export class ApiStack extends Stack {
  /** HTTP APIのURL(SPAの config.json に書く) */
  readonly apiUrl: string;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    const { debates, messages } = props.data;
    const { stateMachine } = props.engine;

    const fn = new NodejsFunction(this, 'Http', {
      entry: path.join(REPO_ROOT, 'app/api/src/http.ts'),
      handler: 'handler',
      runtime: Runtime.NODEJS_24_X,
      timeout: Duration.seconds(10),
      memorySize: 512,
      projectRoot: REPO_ROOT,
      depsLockFilePath: path.join(REPO_ROOT, 'package-lock.json'),
      environment: {
        DEBATES_TABLE: debates.tableName,
        MESSAGES_TABLE: messages.tableName,
        STATE_MACHINE_ARN: stateMachine.stateMachineArn,
        // モデルはコードに固定せず、設定として渡す
        DEBATE_DEFAULTS: JSON.stringify(DEBATE_DEFAULTS),
        // 議論の開始の通知(管理者へのメール)。本文に議論の画面のURLを書く
        NOTIFY_TOPIC_ARN: props.notify.topic.topicArn,
        WEB_ORIGIN: props.hosting.webOrigin,
      },
    });
    props.notify.topic.grantPublish(fn);
    debates.grantReadWriteData(fn);
    // 発言を読む(GET)、議論を消すときに発言を消す(DELETE)
    messages.grantReadWriteData(fn);
    stateMachine.grantStartExecution(fn);
    // 実行中の議論を数える(同時に実行できる議論は全体で1件)
    stateMachine.grant(fn, 'states:ListExecutions');

    // Cognitoのアクセストークンを検証する(アクセストークンの client_id をアプリクライアントのIDと照らし合わせる)
    const authorizer = new HttpJwtAuthorizer('Cognito', props.auth.userPool.userPoolProviderUrl, {
      jwtAudience: [props.auth.webClient.userPoolClientId],
    });

    const api = new HttpApi(this, 'Api', {
      corsPreflight: {
        allowOrigins: [DEV_WEB_ORIGIN, props.hosting.webOrigin],
        allowHeaders: ['Authorization', 'Content-Type'],
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.PATCH, CorsHttpMethod.DELETE],
        maxAge: Duration.hours(1),
      },
    });
    const integration = new HttpLambdaIntegration('HttpIntegration', fn);
    const routes: [HttpMethod, string][] = [
      [HttpMethod.POST, '/debates'],
      [HttpMethod.GET, '/debates'],
      [HttpMethod.GET, '/debates/{debateId}'],
      [HttpMethod.PATCH, '/debates/{debateId}'],
      [HttpMethod.DELETE, '/debates/{debateId}'],
      [HttpMethod.GET, '/models'],
    ];
    for (const [method, routePath] of routes) {
      api.addRoutes({ path: routePath, methods: [method], integration, authorizer });
    }

    this.apiUrl = api.apiEndpoint;
    new CfnOutput(this, 'ApiUrl', { value: this.apiUrl });
  }
}
