import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const rawResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';

    let message: string | string[] = 'Internal server error';
    let errorLabel: string = HttpStatus[status] || 'Error';

    if (typeof rawResponse === 'string') {
      message = rawResponse;
      errorLabel = rawResponse;
    } else if (rawResponse && typeof rawResponse === 'object') {
      const obj = rawResponse as Record<string, any>;
      if (typeof obj.message === 'string' || Array.isArray(obj.message)) {
        message = obj.message;
      } else if (typeof obj.error === 'string') {
        message = obj.error;
      }
      if (typeof obj.error === 'string') {
        errorLabel = obj.error;
      }
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message,
      error: errorLabel,
    });
  }
}
