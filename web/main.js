import { Account, Address, Contract, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative } from '@stellar/stellar-sdk';
import { requestAccess, signTransaction } from '@stellar/freighter-api';

const rpcServer = new rpc.Server('https://soroban-testnet.stellar.org');
const contractId = import.meta.env.VITE_CONTRACT_ID;
const lookup = document.querySelector('#lookup');
const receipt = document.querySelector('#receipt');
const details = document.querySelector('#details');
const release = document.querySelector('#release');
const transaction = document.querySelector('#transaction');
const message = document.querySelector('#message');
const params = new URLSearchParams(location.search);
const addressVal = (address) => Address.fromString(address).toScVal();
let currentId;
let busy = false;

function bytesVal(id) {
  if (!/^[a-f0-9]{64}$/i.test(id)) throw new Error('Enter a 64-character milestone ID.');
  return nativeToScVal(Uint8Array.from(id.match(/../g), (pair) => parseInt(pair, 16)), { type: 'bytes' });
}

function build(source, method, args) {
  if (!contractId) throw new Error('Set VITE_CONTRACT_ID to the deployed testnet contract.');
  return new TransactionBuilder(source, { fee: '1000', networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args)).setTimeout(60).build();
}

async function submit(method, makeArgs) {
  const wallet = await requestAccess();
  if (!wallet.address) throw new Error(wallet.error?.message || 'Connect Freighter to Stellar testnet.');
  const source = await rpcServer.getAccount(wallet.address);
  const prepared = await rpcServer.prepareTransaction(build(source, method, makeArgs(wallet.address)));
  const signed = await signTransaction(prepared.toXDR(), {
    networkPassphrase: Networks.TESTNET,
    address: wallet.address,
  });
  if (!signed.signedTxXdr) throw new Error(signed.error?.message || 'Signature was declined.');
  const submitted = await rpcServer.sendTransaction(TransactionBuilder.fromXDR(signed.signedTxXdr, Networks.TESTNET));
  if (submitted.status !== 'PENDING' && submitted.status !== 'DUPLICATE') {
    throw new Error('Stellar did not accept the transaction.');
  }
  const result = await rpcServer.pollTransaction(submitted.hash);
  if (result.status !== 'SUCCESS') throw new Error('The transaction did not succeed.');
  return submitted.hash;
}

async function show(id, hash) {
  receipt.hidden = true;
  const simulationSource = new Account('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF', '0');
  const result = await rpcServer.simulateTransaction(build(simulationSource, 'get', [bytesVal(id)]));
  if (!rpc.Api.isSimulationSuccess(result) || !result.result) throw new Error('Could not read this milestone from testnet.');
  const milestone = scValToNative(result.result.retval);
  const status = Array.isArray(milestone.status) ? milestone.status[0] : milestone.status;
  const amount = BigInt(milestone.amount);
  details.replaceChildren();
  for (const [label, value] of Object.entries({
    Status: status,
    Amount: `${amount / 10000000n}.${String(amount % 10000000n).padStart(7, '0')} XLM`,
    Client: milestone.client,
    Freelancer: milestone.freelancer,
  })) {
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    details.append(term, description);
  }
  currentId = id;
  lookup.elements.id.value = id;
  const query = new URLSearchParams({ id });
  if (/^[a-f0-9]{64}$/i.test(hash || '')) query.set('tx', hash);
  const url = `?${query}`;
  document.querySelector('#share').href = url;
  transaction.hidden = !query.has('tx');
  if (!transaction.hidden) transaction.href = `https://stellar.expert/explorer/testnet/tx/${hash}`;
  history.replaceState(null, '', url);
  release.hidden = status !== 'Funded';
  receipt.hidden = false;
}

async function run(action) {
  if (busy) return;
  busy = true;
  message.textContent = 'Working…';
  try {
    await action();
    message.textContent = '';
  } catch (error) {
    message.textContent = error.message;
  } finally {
    busy = false;
  }
}

document.querySelector('#fund').addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const form = new FormData(event.target);
    const amount = String(form.get('amount')).trim();
    if (!/^\d+(\.\d{1,7})?$/.test(amount)) throw new Error('Enter an amount with up to seven decimal places.');
    const [whole, fraction = ''] = amount.split('.');
    const stroops = BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, '0'));
    if (stroops <= 0n) throw new Error('Enter an amount above zero.');
    const id = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const hash = await submit('fund', (client) => [
      bytesVal(id), addressVal(client), addressVal(form.get('freelancer').trim()), nativeToScVal(stroops, { type: 'i128' }),
    ]);
    await show(id, hash);
  });
});
lookup.addEventListener('submit', (event) => {
  event.preventDefault();
  run(() => show(lookup.elements.id.value));
});
release.addEventListener('click', () => run(async () => {
  const id = currentId;
  const hash = await submit('release', () => [bytesVal(id)]);
  await show(id, hash);
}));
if (params.has('id')) run(() => show(params.get('id'), params.get('tx')));
