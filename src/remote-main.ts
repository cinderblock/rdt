/**
 * This file is the entry point for the quasi-persistent remote process.
 */
import { createServer } from 'net';
import { Transform } from 'stream';

const listenPort = Number(process.env.LISTEN_PORT || 1337);

class LineBuffer extends Transform {
  private buffer = '';

  _transform(chunk: Buffer, encoding: BufferEncoding, callback: Function) {
    this.buffer += chunk.toString(encoding);
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop()!;
    lines.forEach(line => this.push(line));
    callback();
  }

  _flush(callback: Function) {
    this.push(this.buffer);
    callback();
  }
}

function listen(port: number): Promise<boolean> {
  const server = createServer();

  server.on('connection', async socket => {
    socket.pipe(new LineBuffer()).on('line', async line => {
      try {
        socket.write(eval(line) + '\n');
      } catch (e) {
        console.log(`Error: ${e instanceof Error ? e.message : e}\n`);
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.on('listening', () => {
      resolve(true);
    });

    server.on('error', err => {
      if ('code' in err && err.code === 'EADDRINUSE') {
        resolve(false);
      }
      reject(err);
    });

    server.listen(port);
  });
}

listen(listenPort);
