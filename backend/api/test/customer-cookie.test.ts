import { Contract } from '../src/core/contract';

describe('Customer session request contract', () => {
  const contract = new Contract();
  for (const action of ['refresh', 'logout']) {
    const route = contract.routes.find(r => r.path === `/auth/customer/${action}` && r.method === 'POST')!;
    it(`${action} accepts COOKIE without a token and preserves TOKEN compatibility`, () => {
      expect(() => contract.validate(route.body!, { sessionTransport: 'COOKIE' })).not.toThrow();
      expect(() => contract.validate(route.body!, { refreshToken: 'native-refresh-token' })).not.toThrow();
      expect(() => contract.validate(route.body!, { sessionTransport: 'TOKEN', refreshToken: 'native-refresh-token' })).not.toThrow();
      for (const body of [{}, { sessionTransport: 'TOKEN' }, { sessionTransport: 'LOCAL_STORAGE' }, { sessionTransport: 'COOKIE', unexpected: true }]) {
        expect(() => contract.validate(route.body!, body)).toThrow();
      }
    });
  }
});
