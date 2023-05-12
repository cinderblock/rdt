
import { FileChangeInfo } from 'fs/promises';
import { Target } from './config';
import logger from './log';
import { Path } from 'path-scurry';

async function fileWatcher(filePath:string | Path, targetConfig: Target , trigger(info?: FileChangeInfo<string>)) {

      const localPath = typeof filePath == 'string' ? filePath : filePath.relative();

      logger.debug(`Watching ${localPath}`);

      // TODO: debounce file changes
      let fileChangeTimeout: NodeJS.Timeout | undefined;

      function trigger(info?: FileChangeInfo<string>) {
        clearTimeout(changeTimeout);
        clearTimeout(fileChangeTimeout);

        fileChangeTimeout = setTimeout(() => {
          if (!targetConfig.handler.onFileChanged) {
            logger.debug(`No onFileChanged hook. Changed file: ${localPath}`);
            return;
          }

          targetConfig.handler
            .onFileChanged({ localPath, changeType: 'change', rdt, info })
            .then(change)
            .catch(handleError('while deploying'));
        }, targetConfig.debounceTime ?? 200);
      }

      trigger();

      for await (const event of watch(localPath)) trigger(event);

      // TODO: Handle new files / deleted files
    }
