package com.pulkit.tap2print.common;

public class BadRequestException extends RuntimeException{
    public BadRequestException(String message){
        super(message);
    }
}
