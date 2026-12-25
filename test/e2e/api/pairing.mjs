// The test provides the peer, so a run never reaches a real account.
export const routes = {
  'POST /account/paired-computer': ({ state, body }) => state.pairedPeer(body),
};
