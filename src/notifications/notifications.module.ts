import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [MessagingModule],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
