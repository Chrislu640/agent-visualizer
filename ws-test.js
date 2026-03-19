import WebSocket from 'ws';
import { createHmac } from 'crypto';

const TOKEN = '4f7957105c1514d19fd80c8278412777229644c76360fcc3';

const ws = new WebSocket('ws://127.0.0.1:18789');

ws.on('open', () => {
  console.log('Connected');
  // 网关会自动发送 connect.challenge 事件，等待接收
});

ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());
  console.log('Received:', JSON.stringify(msg, null, 2));

  // 处理挑战 - 收到 connect.challenge 事件后发送 connect 请求
  if (msg.type === 'event' && msg.event === 'connect.challenge' && msg.payload) {
    const { nonce, ts } = msg.payload;
    console.log('Challenge nonce:', nonce);

    // 发送 connect 请求 - 使用网关的自定义协议格式 (type: "req")
    ws.send(JSON.stringify({
      type: 'req',
      id: 'connect_1',
      method: 'connect',
      params: {
        minProtocol: 3,
        maxProtocol: 3,
        client: {
          id: 'cli',
          displayName: 'Agent Visualizer',
          version: '1.0.0',
          platform: 'darwin',
          mode: 'cli'
        },
        scopes: ['operator.admin', 'operator.write'],
        auth: {
          token: TOKEN
        }
      }
    }));
  }

  // 认证成功后的测试
  if (msg.type === 'res' && msg.id === 'connect_1' && msg.ok) {
    console.log('✅ Authenticated!');
    console.log('Response payload:', JSON.stringify(msg.payload, null, 2));

    // 测试发送消息到 agent - 使用 chat.send 方法
    setTimeout(() => {
      console.log('\n--- Testing chat.send method ---');
      ws.send(JSON.stringify({
        type: 'req',
        id: 'chat_send_1',
        method: 'chat.send',
        params: {
          sessionKey: 'agent:test-agent:test-agent',
          message: 'Hello, this is a test message!',
          idempotencyKey: 'test_' + Date.now()
        }
      }));
    }, 500);
  }

  if (msg.type === 'res' && !msg.ok) {
    console.log('❌ Error:', msg.error);
  }

  // 接收 chat.send 响应
  if (msg.type === 'res' && msg.id === 'chat_send_1') {
    console.log('chat.send response:', JSON.stringify(msg, null, 2));
  }
});

ws.on('error', (err) => {
  console.error('WS Error:', err.message);
});

ws.on('close', (code, reason) => {
  console.log('Closed:', code, reason?.toString() || '');
});

setTimeout(() => ws.close(), 10000);
