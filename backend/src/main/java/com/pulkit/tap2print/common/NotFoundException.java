package com.pulkit.tap2print.common;


public class NotFoundException extends RuntimeException{
    public NotFoundException(String message){
        super(message);
    }
}