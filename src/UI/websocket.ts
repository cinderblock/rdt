import { handleLogUpdate, isLogUpdate } from './log';

export async function setupWebSocket() {
  while (true) {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://${location.host}/ws`);

      ws.onopen = () => console.log('Connected to /ws WebSocket endpoint');

      // TODO: handle reconnection/restart of the backend

      ws.onmessage = (message: MessageEvent<string>) => {
        // console.log('Received message from /ws WebSocket endpoint', message);

        const { data: json } = message;

        const payload = JSON.parse(json);

        if (isLogUpdate(payload)) {
          handleLogUpdate(payload);
          return;
        }

        // if (isUpdate(payload)) {
        //   // handleUpdate(payload);
        //   return;
        // }

        console.error('Unknown message type', payload);
      };

      ws.onerror = reject;
      ws.onclose = resolve;

      function sendMessage<T extends Object>(message: T) {
        (message as any).timestamp = Date.now();
        ws.send(JSON.stringify(message));
      }
    }).catch(e => {
      console.error('WebSocket error', e);
    });
    // TODO: cleanup clientEvents listeners?

    // TODO: exponential backoff
  }
}
