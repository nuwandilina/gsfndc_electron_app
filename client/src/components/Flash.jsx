import React from 'react';
import { S, isConnectionError, reconnectApi, handleError } from '../lib/runtime.js';

export function Flash() {
  return (
    <div id="flash">
      {S.apiReconnecting ? (
        <div className="alert alert-info" role="status" aria-live="polite">
          Reconnecting to the server… Your current page is being kept open.
        </div>
      ) : null}
      {S.flash ? (
        <div key={S.flash.n} className={'alert alert-' + S.flash.type}>
          {S.flash.text}
          {isConnectionError() ? (
            <div className="mt-2">
              <button type="button" className="btn btn-outline-primary btn-sm" disabled={S.apiReconnecting}
                onClick={() => reconnectApi().catch(handleError)}>
                {S.apiReconnecting ? 'Reconnecting…' : 'Reconnect'}
              </button>
              <span className="ml-2">No page refresh is needed. If a save was interrupted, check whether it completed before saving again.</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
