import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Response } from './response.entity';
import { Form } from '../forms/form.entity';
import { ResponsesService } from './responses.service';
import { ResponsesController } from './responses.controller';
import { ResponsesGlobalController } from './responses-global.controller';
import { FormsModule } from '../forms/forms.module';

@Module({
  imports: [TypeOrmModule.forFeature([Response, Form]), FormsModule],
  providers: [ResponsesService],
  controllers: [ResponsesController, ResponsesGlobalController],
  exports: [ResponsesService],
})
export class ResponsesModule {}
