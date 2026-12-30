import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Hapi from '@hapi/hapi';
import Inert from '@hapi/inert';
import { Agenda, InMemoryNotificationChannel, toJobId } from 'agenda';
import { MongoBackend } from '@agendajs/mongo-backend';
import { createHapiPlugin } from '../src/middlewares/hapi.js';
import { mockMongo, IMockMongo } from './helpers/mock-mongodb.js';

describe('Hapi GET /api/events', () => {
	let mongo: IMockMongo;
	let agenda: Agenda;
	let channel: InMemoryNotificationChannel;
	let server: Hapi.Server;

	beforeEach(async () => {
		mongo = await mockMongo();
		channel = new InMemoryNotificationChannel();
		await channel.connect();
		agenda = new Agenda({
			backend: new MongoBackend({ mongo: mongo.db }),
			notificationChannel: channel
		});
		await agenda.ready;

		server = Hapi.server({ host: '127.0.0.1' });
		await server.register(Inert);
		await server.register({ plugin: createHapiPlugin(agenda), options: {} });
		await server.start();
	});

	afterEach(async () => {
		await server.stop();
		await mongo.disconnect();
	});

	it.each(['gzip', 'deflate'])('streams job state notifications with %s', async encoding => {
		const res = await fetch(`${server.info.uri}/api/events`, {
			headers: { 'Accept-Encoding': encoding },
			signal: AbortSignal.timeout(5000)
		});
		expect(res.status).toBe(200);
		expect(res.headers.get('content-encoding')).toBe(encoding);

		const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
		let received = '';
		const nextEvent = async () => {
			while (!received.includes('\n\n')) {
				const { done, value } = await reader.read();
				if (done) throw new Error('the event stream ended');
				received += value;
			}
			const end = received.indexOf('\n\n') + 2;
			const event = received.slice(0, end);
			received = received.slice(end);
			return event;
		};

		expect(await nextEvent()).toContain('"connected":true');

		await channel.publishState({
			type: 'start',
			jobId: toJobId('some-id'),
			jobName: 'test-job',
			timestamp: new Date()
		});
		expect(await nextEvent()).toContain('"jobName":"test-job"');

		await reader.cancel();
	});
});
