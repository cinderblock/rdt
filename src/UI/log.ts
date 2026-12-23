import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { isObject } from './util/isObject';
import EventEmitter from 'eventemitter3';

/**
 * Keep track of the order of log messages locally
 */
let clientLogIndex = 0;

/**
 * Update from dev server that includes a log message.
 */
export type LogUpdate = {
  type: 'log';
  data: LogData;
};

/**
 * Log data that is sent from the server.
 */
export type LogData = {
  clientLogOrderIndex: number; // Added locally
  index: number; // Added by the server
  time: number;
  level: string;
  message: string;
  label?: string;
};

const updates = new EventEmitter();
function registerUpdateEvent(callback: (update: LogData) => void) {
  updates.on('update', callback);
  return () => {
    updates.off('update', callback);
  };
}

/**
 * Check if a message is a log update.
 *
 * @param message
 * @returns
 */
export function isLogUpdate(message: any): message is LogUpdate {
  if (!isObject(message)) return false;
  if (message.type !== 'log') return false;

  // Some basic validation
  if (!isObject(message.data)) return false;
  if (typeof message.data.index !== 'number') return false;
  if (typeof message.data.time !== 'number') return false;
  if (typeof message.data.level !== 'string') return false;
  if (typeof message.data.message !== 'string') return false;
  if (typeof (message.data.label ?? '') !== 'string') return false;

  // TODO: actually validate the data
  return true;
}

const history: LogData[] = [];

/**
 * Handle a log update from the server.
 *
 * Adds the update to the history and emits an event.
 *
 * @param update
 */
export function handleLogUpdate(update: LogUpdate) {
  // Add an order index to the update
  update.data.clientLogOrderIndex = clientLogIndex++;

  history.push(update.data);

  updates.emit('update', update.data);

  // console.log('Got update:', update.data.index, update.data.clientLogOrderIndex, history.length);
}

export function useLogLabels() {
  const [labels, setLabels] = useState<string[]>(
    history.map(({ label }) => label).filter((v, i, a) => a.indexOf(v) === i) as string[],
  );

  useEffect(
    () =>
      registerUpdateEvent(({ label }) => {
        if (label && !labels.includes(label)) {
          // console.log('Adding label:', label);
          setLabels([...labels, label]);

          // Fix issue when all the logs come in at once
          labels.push(label);
        }
      }),
    [setLabels, labels],
  );

  return labels;
}

export function useLogs(isIncluded: (update: LogData) => boolean) {
  const [logs, setLogs] = useState<LogData[]>(history.filter(isIncluded));

  useEffect(
    () =>
      registerUpdateEvent(update => {
        if (!isIncluded(update)) return;

        setLogs([...logs, update]);

        // Fix issue when all the logs come in at once
        logs.push(update);
        // TODO: Is there a better way to do this?
      }),
    [isIncluded, logs, setLogs],
  );

  return logs;
}

export function useLogsStore(isIncluded: (update: LogData) => boolean) {
  return useSyncExternalStore<LogData[]>(
    useMemo(
      () => (onStoreChange: () => void) => registerUpdateEvent(update => isIncluded(update) && onStoreChange()),
      [isIncluded],
    ),
    useMemo(() => () => history.filter(isIncluded), [history, isIncluded, clientLogIndex]),
  );
}

export function useClientIndex() {
  const [index, setIndex] = useState(clientLogIndex);

  useEffect(() => registerUpdateEvent(() => setIndex(clientLogIndex)), [setIndex]);

  return index;
}
