import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { QueueModule } from '../queue/queue.module';
import { MessagingController } from './messaging.controller';
import { MessagingWebhookController } from './messaging-webhook.controller';
import { NotificationService } from './notification.service';
import { NotificationPublisher } from './notification.publisher';
import { NotificationSubscriber } from './notification.subscriber';
import { TemplateService } from './template.service';
import { MessagingWebhookService } from './messaging-webhook.service';
import { InboxService } from './inbox.service';

import { MessagesService } from './messages.service';

@Global()
@Module({
  imports: [AuthModule, TenancyModule, QueueModule],
  controllers: [MessagingController, MessagingWebhookController],
  providers: [
    InboxService,
    MessagesService,
    NotificationService,
    NotificationPublisher,
    NotificationSubscriber,
    TemplateService,
    MessagingWebhookService,
  ],
  exports: [NotificationService, NotificationPublisher, TemplateService],
})
export class MessagingModule {}
