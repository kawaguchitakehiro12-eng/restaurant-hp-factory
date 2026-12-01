import {civilDate} from '@/lib/operations/model';
/** A service end date is inclusive; its next midnight JST is exclusive. No job is required. */
export function contractEndInstant(endOn:string){civilDate(endOn);return Date.parse(endOn+'T00:00:00+09:00')+86400000;}
export function effectiveContractEnded(c:{state:string;ended_on:string|null},now=Date.now()){
 if(!Number.isFinite(now))throw Error('LEDGER_CLOCK_INVALID');
 return ['ended','cancelled'].includes(c.state)||Boolean(c.ended_on&&now>=contractEndInstant(c.ended_on));
}
