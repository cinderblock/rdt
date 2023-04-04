/**
 * Tools that do useful things on remote in RDT
 */

import { SSH2Promise } from 'ssh2-promise';
import { Target } from './config';
import { BuildResult } from './BuildAndDeployHandler';
import log from './log';

log.debug(`Hello from remote.ts!`);

export class Remote {
  constructor(targetName, targetConfig, connection);
}
